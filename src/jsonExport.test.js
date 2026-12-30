import { parseInput } from "./hexUtils";
import { decodeProto } from "./protobufDecoder";
import { parseSchema } from "./protoSchema";
import { rawResultToJson, schemaResultToJson } from "./jsonExport";

function raw(hex, parseDelimited, selectedTypes) {
  const buffer = parseInput(hex);
  return rawResultToJson(
    decodeProto(buffer, parseDelimited),
    buffer,
    selectedTypes
  );
}

function interpretation(field, type) {
  return field.interpretations.find(i => i.type === type);
}

describe("rawResultToJson", () => {
  it("keeps repeated field numbers in order", () => {
    const json = raw("08 96 01 12 02 08 01 12 02 08 02");
    const fields = json.messages[0].fields;

    expect(fields.map(f => f.fieldNumber)).toEqual([1, 2, 2]);
    expect(fields[0]).toEqual({
      byteRange: [0, 3],
      fieldNumber: 1,
      wireType: 0,
      wireTypeName: "varint",
      bytes: "08 96 01",
      interpretations: [
        { type: "uint", value: "150" },
        { type: "int8", value: "-106" },
        { type: "sint", value: "75" }
      ]
    });
    expect(json.leftOver).toBeNull();
  });

  it("writes nested messages with byte ranges inside the field", () => {
    const json = raw("08 96 01 12 02 08 01 12 02 08 02");
    const nested = interpretation(json.messages[0].fields[2], "protobuf");

    expect(nested.fields).toEqual([
      {
        byteRange: [0, 2],
        fieldNumber: 1,
        wireType: 0,
        wireTypeName: "varint",
        bytes: "08 02",
        interpretations: [
          { type: "uint", value: "2" },
          { type: "sint", value: "1" }
        ]
      }
    ]);
  });

  it("lists every reading of a length-delimited field, best guess first", () => {
    const field = raw("0a 02 08 01").messages[0].fields[0];

    expect(field.wireTypeName).toBe("len_delim");
    expect(field.interpretations.map(i => i.type).sort()).toEqual([
      "bytes",
      "protobuf",
      "string"
    ]);
    expect(field.selected).toBe(field.interpretations[0].type);
    expect(interpretation(field, "bytes").value).toBe("08 01");
  });

  it("uses the types picked in the table", () => {
    const selectedTypes = new Map([["0", "protobuf"], ["0.0", "bytes"]]);
    const field = raw("0a 04 0a 02 08 01", false, selectedTypes).messages[0]
      .fields[0];

    expect(field.selected).toBe("protobuf");
    expect(interpretation(field, "protobuf").fields[0].selected).toBe("bytes");
  });

  it("keeps bytes that are neither text nor a message as hex", () => {
    const field = raw("2a 02 ff fe").messages[0].fields[0];

    expect(field.bytes).toBe("2a 02 ff fe");
    expect(field.selected).toBe("bytes");
    expect(field.interpretations).toEqual([{ type: "bytes", value: "ff fe" }]);
  });

  it("writes large integers as exact strings", () => {
    const fields = raw(
      "08 81 80 80 80 80 80 80 10 10 ff ff ff ff ff ff ff ff ff 01 19 ff ff ff ff ff ff ff ff"
    ).messages[0].fields;

    expect(interpretation(fields[0], "uint").value).toBe("9007199254740993");
    expect(interpretation(fields[1], "uint").value).toBe(
      "18446744073709551615"
    );
    expect(interpretation(fields[1], "int64").value).toBe("-1");
    expect(interpretation(fields[2], "uint").value).toBe(
      "18446744073709551615"
    );
    expect(interpretation(fields[2], "int").value).toBe("-1");
  });

  it("writes floats as numbers and NaN or Infinity as text", () => {
    const fields = raw(
      "1d 00 00 80 3f 1d 00 00 c0 7f 21 00 00 00 00 00 00 f0 7f"
    ).messages[0].fields;

    expect(interpretation(fields[0], "float").value).toBe(1);
    expect(interpretation(fields[0], "int").value).toBe("1065353216");
    expect(interpretation(fields[1], "float").value).toBe("NaN");
    expect(interpretation(fields[2], "double").value).toBe("Infinity");
  });

  it("splits length delimited input into messages", () => {
    const json = raw("02 08 01 02 08 02", true);

    expect(json.messages).toHaveLength(2);
    expect(json.messages[1].lengthPrefix).toEqual({
      byteRange: [3, 4],
      value: 2
    });
    expect(json.messages[1].fields[0].byteRange).toEqual([4, 6]);
    expect(json.messages[1].fields[0].bytes).toBe("08 02");
  });

  it("finds the type picked in the second delimited message", () => {
    const json = raw(
      "02 08 01 04 0a 02 08 01",
      true,
      new Map([["3", "bytes"]])
    );
    expect(json.messages[1].fields[0].selected).toBe("bytes");
  });

  it("keeps the bytes it could not decode", () => {
    const json = raw("08 01 ff ff");

    expect(json.messages[0].fields).toHaveLength(1);
    expect(json.leftOver).toEqual({ byteRange: [2, 4], bytes: "ff ff" });
  });

  it("counts byte ranges from the start of gRPC input", () => {
    const field = raw("00 00 00 00 02 08 01").messages[0].fields[0];
    expect(field.byteRange).toEqual([5, 7]);
  });

  it("survives a round trip through JSON", () => {
    const json = raw("08 96 01 12 02 08 01 1d 00 00 c0 7f 2a 02 ff fe 08");
    expect(JSON.parse(JSON.stringify(json))).toEqual(json);
  });
});

const PROTO = `
syntax = "proto3";
package test;
enum Color { RED = 0; GREEN = 1; }
message Inner { string label = 1; }
message Sample {
  int32 small = 1;
  int64 big = 2;
  bool flag = 3;
  float ratio = 4;
  double huge = 5;
  repeated int32 list = 6;
  Inner inner = 7;
  map<string, int32> counts = 8;
  Color color = 9;
  bytes data = 10;
}`;

function withSchema(hex) {
  const buffer = parseInput(hex);
  const type = parseSchema(PROTO)["test.Sample"];
  return schemaResultToJson(decodeProto(buffer), type, buffer, new Map());
}

describe("schemaResultToJson", () => {
  it("writes names, declared types and typed values", () => {
    const json = withSchema(
      "08 ff ff ff ff ff ff ff ff ff 01 10 81 80 80 80 80 80 80 10 18 01 " +
        "25 00 00 c0 7f 29 00 00 00 00 00 00 f0 ff 32 03 01 02 03 " +
        "48 01 52 02 ff fe"
    );
    const values = json.messages[0].fields.map(f => [
      f.name,
      f.declaredType,
      f.value
    ]);

    expect(json.view).toBe("schema");
    expect(json.message).toBe("test.Sample");
    expect(json.matchesSchema).toBe(true);
    expect(values).toEqual([
      ["small", "int32", -1],
      ["big", "int64", "9007199254740993"],
      ["flag", "bool", true],
      ["ratio", "float", "NaN"],
      ["huge", "double", "-Infinity"],
      ["list", "repeated int32", [1, 2, 3]],
      ["color", "Color", "GREEN (1)"],
      ["data", "bytes", "ff fe"]
    ]);
    expect(json.messages[0].fields[5].packed).toBe(true);
    expect(json.messages[0].fields[0].bytes).toBe(
      "08 ff ff ff ff ff ff ff ff ff 01"
    );
  });

  it("writes nested messages and maps", () => {
    const fields = withSchema("3a 03 0a 01 61 42 05 0a 01 6b 10 07").messages[0]
      .fields;

    expect(fields[0].name).toBe("inner");
    expect(fields[0].fields[0]).toMatchObject({
      byteRange: [0, 3],
      name: "label",
      declaredType: "string",
      value: "a"
    });
    expect(fields[0].leftOver).toBeNull();
    expect(fields[1].declaredType).toBe("map<string, int32>");
    expect(fields[1].fields.map(f => [f.name, f.value])).toEqual([
      ["key", "k"],
      ["value", 7]
    ]);
  });

  it("keeps fields that are not in the .proto", () => {
    const json = withSchema("08 01 98 06 05");
    const unknown = json.messages[0].fields[1];

    expect(json.matchesSchema).toBe(true);
    expect(unknown).toMatchObject({
      fieldNumber: 99,
      name: null,
      declaredType: null,
      unknown: true
    });
    expect(interpretation(unknown, "uint").value).toBe("5");
  });

  it("keeps fields whose bytes do not match the .proto", () => {
    const json = withSchema("0a 01 61");
    const field = json.messages[0].fields[0];

    expect(json.matchesSchema).toBe(false);
    expect(field).toMatchObject({ name: "small", mismatch: true });
    expect(field.value).toBeUndefined();
    expect(interpretation(field, "string").value).toBe("a");
  });

  it("keeps the bytes it could not decode", () => {
    const json = withSchema("08 01 ff ff");
    expect(json.matchesSchema).toBe(false);
    expect(json.leftOver).toEqual({ byteRange: [2, 4], bytes: "ff ff" });
  });

  it("splits length delimited input into messages", () => {
    const buffer = parseInput("02 08 01 02 08 02");
    const type = parseSchema(PROTO)["test.Sample"];
    const json = schemaResultToJson(decodeProto(buffer, true), type, buffer);

    expect(json.messages.map(m => m.lengthPrefix.value)).toEqual([2, 2]);
    expect(json.messages.map(m => m.fields[0].value)).toEqual([1, 2]);
  });
});
