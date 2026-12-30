import JSBI from "jsbi";
import protobuf from "protobufjs";
import { bufferLeToBeHex, bufferToPrettyHex } from "./hexUtils";
import { interpretAsSignedType, interpretAsTwosComplement } from "./intUtils";
import { decodeProto, TYPES } from "./protobufDecoder";
import { decodeStringOrBytes } from "./protobufPartDecoder";
import { decodeVarint } from "./varintUtils";

const WIRE_TYPES = {
  int32: TYPES.VARINT,
  int64: TYPES.VARINT,
  uint32: TYPES.VARINT,
  uint64: TYPES.VARINT,
  sint32: TYPES.VARINT,
  sint64: TYPES.VARINT,
  bool: TYPES.VARINT,
  fixed64: TYPES.FIXED64,
  sfixed64: TYPES.FIXED64,
  double: TYPES.FIXED64,
  string: TYPES.LENDELIM,
  bytes: TYPES.LENDELIM,
  fixed32: TYPES.FIXED32,
  sfixed32: TYPES.FIXED32,
  float: TYPES.FIXED32
};

function wireTypeOf(field) {
  if (field.map || field.resolvedType instanceof protobuf.Type) {
    return TYPES.LENDELIM;
  }
  if (field.resolvedType instanceof protobuf.Enum) {
    return TYPES.VARINT;
  }
  return WIRE_TYPES[field.type];
}

function typeName(field) {
  if (field.map) {
    return `map<${field.keyType}, ${field.type}>`;
  }
  return (field.repeated ? "repeated " : "") + field.type;
}

// Shortest text that is still the same 32-bit float, e.g. 1.23 and not 1.2300000190734863
function formatFloat(value) {
  for (let precision = 6; precision < 9; precision++) {
    const short = Number(value.toPrecision(precision));
    if (Math.fround(short) === value) {
      return String(short);
    }
  }
  return String(value);
}

function unsigned(value, bits) {
  return JSBI.asUintN(bits, JSBI.BigInt(value));
}

function signed(value, bits) {
  return interpretAsTwosComplement(unsigned(value, bits), bits);
}

function fixed64(buffer) {
  return JSBI.BigInt("0x" + bufferLeToBeHex(buffer));
}

function formatEnum(value, type) {
  const number = signed(value, 32).toString();
  const name = type.valuesById[number];
  return name === undefined ? number : `${name} (${number})`;
}

function formatValue(value, field) {
  if (field.resolvedType instanceof protobuf.Enum) {
    return formatEnum(value, field.resolvedType);
  }
  switch (field.type) {
    case "int32":
      return signed(value, 32).toString();
    case "int64":
      return signed(value, 64).toString();
    case "uint32":
      return unsigned(value, 32).toString();
    case "uint64":
      return unsigned(value, 64).toString();
    case "sint32":
      return interpretAsSignedType(unsigned(value, 32)).toString();
    case "sint64":
      return interpretAsSignedType(unsigned(value, 64)).toString();
    case "bool":
      return String(value.toString() !== "0");
    case "fixed32":
      return String(value.readUInt32LE(0));
    case "sfixed32":
      return String(value.readInt32LE(0));
    case "float":
      return formatFloat(value.readFloatLE(0));
    case "fixed64":
      return fixed64(value).toString();
    case "sfixed64":
      return interpretAsTwosComplement(fixed64(value), 64).toString();
    case "double":
      return String(value.readDoubleLE(0));
    case "string":
      return decodeStringOrBytes(value).value;
    default:
      return bufferToPrettyHex(value);
  }
}

// Several numbers stored one after another in a single field
function formatPacked(buffer, field) {
  const wireType = wireTypeOf(field);
  const values = [];
  let offset = 0;
  while (offset < buffer.length) {
    let value;
    if (wireType === TYPES.VARINT) {
      const varint = decodeVarint(buffer, offset);
      value = varint.value;
      offset += varint.length;
    } else {
      const size = wireType === TYPES.FIXED32 ? 4 : 8;
      if (offset + size > buffer.length) {
        throw new RangeError("Not enough bytes left");
      }
      value = buffer.slice(offset, offset + size);
      offset += size;
    }
    values.push(formatValue(value, field));
  }
  return values;
}

function fieldsOf(type) {
  const fields = {};
  for (const field of type.fieldsArray) {
    fields[field.id] = field.resolve();
  }
  return fields;
}

// A map is sent as a list of small messages with a key and a value
function mapEntryFields(field) {
  return {
    1: { name: "key", type: field.keyType },
    2: { name: "value", type: field.type, resolvedType: field.resolvedType }
  };
}

function decodeFields(parts, fields) {
  return parts.map(part => {
    const { byteRange, index, type, value } = part;
    const field = fields[index];
    if (type === TYPES.MSG_LEN_DELIMITER || !field) {
      return { byteRange, index, part };
    }

    const row = { byteRange, index, name: field.name, type: typeName(field) };
    const wireType = wireTypeOf(field);

    if (field.map || field.resolvedType instanceof protobuf.Type) {
      if (type === TYPES.LENDELIM) {
        const nestedFields = field.map
          ? mapEntryFields(field)
          : fieldsOf(field.resolvedType);
        const message = decodeProto(value);
        return {
          ...row,
          rows: decodeFields(message.parts, nestedFields),
          leftOver: message.leftOver
        };
      }
    } else if (type === wireType) {
      return { ...row, value: formatValue(value, field) };
    } else if (
      field.repeated &&
      type === TYPES.LENDELIM &&
      wireType !== TYPES.LENDELIM
    ) {
      try {
        const values = formatPacked(value, field);
        return { ...row, value: `[${values.join(", ")}]`, values };
      } catch (err) {
        return { ...row, part, mismatch: true };
      }
    }

    return { ...row, part, mismatch: true };
  });
}

export function decodeWithSchema(parts, type) {
  return decodeFields(parts, fieldsOf(type));
}

// Whether the bytes cannot be this message. An unknown field alone is fine, as
// the sender may have a newer .proto.
export function hasMismatch(rows) {
  return rows.some(
    row =>
      row.mismatch ||
      (row.rows && (row.leftOver.length > 0 || hasMismatch(row.rows)))
  );
}
