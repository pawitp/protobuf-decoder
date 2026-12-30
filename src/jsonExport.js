import { bufferToPrettyHex } from "./hexUtils";
import { splitDelimitedPartsInMessages } from "./ProtobufDisplay";
import { decodeProto, TYPES, typeToString } from "./protobufDecoder";
import {
  decodeFixed32,
  decodeFixed64,
  decodeLenDelim,
  decodeVarintParts
} from "./protobufPartDecoder";
import { decodeWithSchema, hasMismatch } from "./schemaDecoder";

// JSON has no NaN or Infinity, so write those as strings
function jsonNumber(value) {
  return Number.isFinite(value) ? value : String(value);
}

// Integers are strings, as a 64-bit one does not fit in a JavaScript number
function reading(r) {
  const isFloat = r.type === "float" || r.type === "double";
  return {
    type: r.type,
    value: isFloat ? jsonNumber(r.value) : String(r.value)
  };
}

function leftOverJson(leftOver, length) {
  return leftOver.length
    ? {
        byteRange: [length - leftOver.length, length],
        bytes: bufferToPrettyHex(leftOver)
      }
    : null;
}

function fieldBase(part, buffer) {
  return {
    byteRange: part.byteRange,
    fieldNumber: part.index,
    wireType: part.type,
    wireTypeName: typeToString(part.type),
    bytes: bufferToPrettyHex(buffer.slice(part.byteRange[0], part.byteRange[1]))
  };
}

// Every reading of a field without a .proto. For a length-delimited field,
// "selected" is the type shown in the table.
function rawReadings(part, path, selectedTypes) {
  switch (part.type) {
    case TYPES.VARINT:
      return { interpretations: decodeVarintParts(part.value).map(reading) };
    case TYPES.FIXED32:
      return { interpretations: decodeFixed32(part.value).map(reading) };
    case TYPES.FIXED64:
      return { interpretations: decodeFixed64(part.value).map(reading) };
    default: {
      const choices = decodeLenDelim(part.value);
      const chosen = selectedTypes && selectedTypes.get(path);
      const selected = (choices.find(c => c.type === chosen) || choices[0])
        .type;
      return {
        selected,
        interpretations: choices.map(c =>
          c.type === "protobuf"
            ? {
                type: c.type,
                fields: rawFields(
                  c.value.parts,
                  part.value,
                  path + ".",
                  selectedTypes
                )
              }
            : { type: c.type, value: c.value }
        )
      };
    }
  }
}

function rawField(part, buffer, path, selectedTypes) {
  return {
    ...fieldBase(part, buffer),
    ...rawReadings(part, path, selectedTypes)
  };
}

function rawFields(parts, buffer, prefix, selectedTypes) {
  return parts.map((part, i) =>
    rawField(part, buffer, prefix + i, selectedTypes)
  );
}

// Splits the parts into messages, the same way as the table does
function toMessages(parts, toFields) {
  let index = 0;
  return splitDelimitedPartsInMessages(parts).map((messageParts, i) => {
    const message = {};
    const first = messageParts[0];
    if (first.type === TYPES.MSG_LEN_DELIMITER) {
      message.lengthPrefix = { byteRange: first.byteRange, value: first.value };
    }
    message.fields = toFields(messageParts, i, index);
    index += messageParts.length;
    return message;
  });
}

// The result without a .proto file. selectedTypes holds the types picked in
// the table, by the path of the field.
export function rawResultToJson(decoded, buffer, selectedTypes) {
  return {
    view: "raw",
    messages: toMessages(decoded.parts, (parts, i, start) =>
      parts
        .map((part, j) =>
          part.type === TYPES.MSG_LEN_DELIMITER
            ? null
            : rawField(part, buffer, String(start + j), selectedTypes)
        )
        .filter(Boolean)
    ),
    leftOver: leftOverJson(decoded.leftOver, buffer.length)
  };
}

const NUMBER_TYPES = [
  "int32",
  "uint32",
  "sint32",
  "fixed32",
  "sfixed32",
  "float",
  "double"
];

// Values with a .proto file, typed like the proto3 JSON mapping: 64-bit
// integers, enums, strings and bytes (as hex) stay text.
function schemaValue(text, declaredType) {
  const type = declaredType.replace(/^repeated /, "");
  if (type === "bool") {
    return text === "true";
  }
  if (NUMBER_TYPES.includes(type)) {
    return jsonNumber(Number(text));
  }
  return text;
}

function schemaFields(parts, rows, buffer, prefix, selectedTypes) {
  return rows
    .map((row, i) => {
      const part = parts[i];
      if (part.type === TYPES.MSG_LEN_DELIMITER) {
        return null;
      }
      const path = prefix + i;
      const field = {
        ...fieldBase(part, buffer),
        name: row.name || null,
        declaredType: row.type || null
      };

      if (!row.name || row.mismatch) {
        return {
          ...field,
          ...(row.name ? { mismatch: true } : { unknown: true }),
          ...rawReadings(part, path + ":0", selectedTypes)
        };
      }
      if (row.rows) {
        const message = decodeProto(part.value);
        return {
          ...field,
          fields: schemaFields(
            message.parts,
            row.rows,
            part.value,
            path + ".",
            selectedTypes
          ),
          leftOver: leftOverJson(message.leftOver, part.value.length)
        };
      }
      if (row.values) {
        return {
          ...field,
          packed: true,
          value: row.values.map(v => schemaValue(v, row.type))
        };
      }
      return { ...field, value: schemaValue(row.value, row.type) };
    })
    .filter(Boolean);
}

// The result with a .proto file. Fields that are not in the .proto, or whose
// bytes do not match it, are kept with their raw readings.
export function schemaResultToJson(decoded, type, buffer, selectedTypes) {
  let matches = decoded.leftOver.length === 0;
  const messages = toMessages(decoded.parts, (parts, i) => {
    const rows = decodeWithSchema(parts, type);
    matches = matches && !hasMismatch(rows);
    return schemaFields(parts, rows, buffer, `${i}/`, selectedTypes);
  });

  return {
    view: "schema",
    message: type.fullName.replace(/^\./, ""),
    matchesSchema: matches,
    messages,
    leftOver: leftOverJson(decoded.leftOver, buffer.length)
  };
}

export function downloadJson(data, fileName) {
  const text = JSON.stringify(data, null, 2) + "\n";
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before letting go
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
