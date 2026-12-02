import protobuf from "protobufjs";
import { parseInput } from "./hexUtils";
import { decodeProto } from "./protobufDecoder";
import { parseSchema } from "./protoSchema";
import { decodeWithSchema, hasMismatch } from "./schemaDecoder";

const NUMBERS = [
  "int32",
  "int64",
  "uint32",
  "uint64",
  "sint32",
  "sint64",
  "fixed32",
  "sfixed32",
  "fixed64",
  "sfixed64",
  "float",
  "double"
];

function decode(buffer, type) {
  return decodeWithSchema(decodeProto(buffer).parts, type);
}

// Encodes with protobufjs, so the expected bytes do not come from our own code
function roundTrip(proto, value) {
  const type = parseSchema(proto).M;
  const bytes = type.encode(type.fromObject(value)).finish();
  return decode(parseInput(Buffer.from(bytes).toString("hex")), type);
}

describe("decodeWithSchema", () => {
  it("uses the names and types of the proto", () => {
    const type = parseSchema(
      'syntax = "proto3"; message M { string name = 1; string place = 2; }'
    ).M;
    // Without the proto, "Mohan" looks like an embedded message. Has a gRPC header.
    const rows = decode(
      parseInput("00000000150a054d6f68616e120c416b6b6979616d7061747479"),
      type
    );
    expect(rows.map(r => [r.name, r.type, r.value])).toEqual([
      ["name", "string", "Mohan"],
      ["place", "string", "Akkiyampatty"]
    ]);
    expect(hasMismatch(rows)).toBe(false);
  });

  it.each([
    ["int32", -1, "-1"],
    ["int32", -2147483648, "-2147483648"],
    ["int64", "-9223372036854775808", "-9223372036854775808"],
    ["int64", "9007199254740993", "9007199254740993"],
    ["uint32", 4294967295, "4294967295"],
    ["uint64", "18446744073709551615", "18446744073709551615"],
    ["sint32", -75, "-75"],
    ["sint64", "-9223372036854775808", "-9223372036854775808"],
    ["fixed32", 4294967295, "4294967295"],
    ["sfixed32", -5, "-5"],
    ["fixed64", "18446744073709551615", "18446744073709551615"],
    ["sfixed64", "-5", "-5"],
    ["float", 1.23, "1.23"],
    ["double", 1.23, "1.23"],
    ["bool", true, "true"],
    ["string", "héllo", "héllo"]
  ])("decodes %s %s", (type, value, expected) => {
    const rows = roundTrip(`syntax = "proto3"; message M { ${type} a = 1; }`, {
      a: value
    });
    expect(rows[0].value).toBe(expected);
  });

  it("decodes bytes as hex", () => {
    const type = parseSchema('syntax = "proto3"; message M { bytes a = 1; }').M;
    expect(decode(parseInput("0a024869"), type)[0].value).toBe("48 69");
  });

  it.each(NUMBERS)("decodes a packed list of %s", type => {
    const rows = roundTrip(
      `syntax = "proto3"; message M { repeated ${type} a = 1; }`,
      { a: [1, 2, 300] }
    );
    expect(rows.length).toBe(1);
    expect(rows[0].value).toBe("[1, 2, 300]");
  });

  it("decodes a list that is not packed", () => {
    const rows = roundTrip(
      'syntax = "proto3"; message M { repeated int32 a = 1 [packed = false]; }',
      { a: [1, 2] }
    );
    expect(rows.map(r => r.value)).toEqual(["1", "2"]);
  });

  it("decodes enums, including unknown values", () => {
    const proto =
      'syntax = "proto3"; enum Color { RED = 0; BLUE = 1; } message M { Color a = 1; repeated Color b = 2; }';
    const rows = roundTrip(proto, { a: 1, b: [0, 7] });
    expect(rows.map(r => r.value)).toEqual(["BLUE (1)", "[RED (0), 7]"]);
  });

  it("decodes messages inside messages", () => {
    const rows = roundTrip(
      'syntax = "proto3"; message M { message In { int32 x = 1; } In a = 1; }',
      { a: { x: 5 } }
    );
    expect(rows[0].type).toBe("In");
    expect(rows[0].rows[0]).toMatchObject({ name: "x", value: "5" });
  });

  it("decodes maps", () => {
    const rows = roundTrip(
      'syntax = "proto3"; message M { message In { bool ok = 1; } map<string, In> a = 1; }',
      { a: { k: { ok: true } } }
    );
    expect(rows[0].type).toBe("map<string, In>");
    expect(rows[0].rows[0]).toMatchObject({ name: "key", value: "k" });
    expect(rows[0].rows[1].rows[0]).toMatchObject({
      name: "ok",
      value: "true"
    });
  });

  it("keeps fields that are not in the proto", () => {
    const type = parseSchema('syntax = "proto3"; message M { int32 a = 1; }').M;
    const rows = decode(parseInput("08011002"), type);
    expect(rows[1].name).toBeUndefined();
    expect(rows[1].part.index).toBe(2);
    expect(hasMismatch(rows)).toBe(false);
  });

  it.each([
    ["a number where the proto has text", "string a = 1;", "0801"],
    ["text where the proto has a number", "int32 a = 1;", "0a024869"],
    ["a broken packed list", "repeated fixed32 a = 1;", "0a03010203"],
    ["a number where the proto has a message", "M a = 1;", "0801"],
    ["a broken nested message", "M a = 1;", "0a02ffff"]
  ])("reports %s", (_, field, hex) => {
    const type = parseSchema(`syntax = "proto3"; message M { ${field} }`).M;
    expect(hasMismatch(decode(parseInput(hex), type))).toBe(true);
  });
});

describe("parseSchema", () => {
  it("lists messages by full name, without the well-known ones", () => {
    const messages = parseSchema(
      'syntax = "proto3"; package a.b; import "google/protobuf/timestamp.proto"; message M { message In {} google.protobuf.Timestamp t = 1; }'
    );
    expect(Object.keys(messages)).toEqual(["a.b.M", "a.b.M.In"]);
    expect(messages["a.b.M"].fields.t.resolvedType).toBeInstanceOf(
      protobuf.Type
    );
  });

  it.each([
    ["text that is not a proto", "hello", /illegal token/],
    ["a broken message", 'syntax = "proto3"; message A {', /illegal|expected/],
    ["an unknown type", 'syntax = "proto3"; message A { B b = 1; }', /no such/],
    ["no messages", 'syntax = "proto3";', /no message found/],
    [
      "an import of another file",
      'syntax = "proto3"; import "other.proto"; message A {}',
      /"other.proto" is imported/
    ]
  ])("fails clearly for %s", (_, text, error) => {
    expect(() => parseSchema(text)).toThrow(error);
  });
});
