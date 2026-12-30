import JSBI from "jsbi";
import { bufferLeToBeHex, bufferToPrettyHex } from "./hexUtils";
import { interpretAsSignedType, interpretAsTwosComplement } from "./intUtils";
import { decodeProto } from "./protobufDecoder";

export function decodeFixed32(value) {
  const floatValue = value.readFloatLE(0);
  const intValue = value.readInt32LE(0);
  const uintValue = value.readUInt32LE(0);

  const result = [];

  result.push({ type: "int", value: intValue });

  if (intValue !== uintValue) {
    result.push({ type: "uint", value: uintValue });
  }

  result.push({ type: "float", value: floatValue });

  return result;
}

export function decodeFixed64(value) {
  const floatValue = value.readDoubleLE(0);
  const uintValue = JSBI.BigInt("0x" + bufferLeToBeHex(value));
  const intValue = interpretAsTwosComplement(uintValue, 64);

  const result = [];

  result.push({ type: "int", value: intValue.toString() });

  if (intValue !== uintValue) {
    result.push({ type: "uint", value: uintValue.toString() });
  }

  result.push({ type: "double", value: floatValue });

  return result;
}

export function decodeVarintParts(value) {
  const result = [];
  const uintVal = JSBI.BigInt(value);
  result.push({ type: "uint", value: uintVal.toString() });

  for (const bits of [8, 16, 32, 64]) {
    const intVal = interpretAsTwosComplement(uintVal, bits);
    if (intVal !== uintVal) {
      result.push({ type: "int" + bits, value: intVal.toString() });
    }
  }

  const signedIntVal = interpretAsSignedType(uintVal);
  if (signedIntVal !== uintVal) {
    result.push({ type: "sint", value: signedIntVal.toString() });
  }

  return result;
}

export function decodeStringOrBytes(value) {
  if (!value.length) {
    return { type: "string|bytes", value: "" };
  }
  const td = new TextDecoder("utf-8", { fatal: true });
  try {
    return { type: "string", value: td.decode(value) };
  } catch (e) {
    return { type: "bytes", value: bufferToPrettyHex(value) };
  }
}

// Text is often a valid message by accident, "email" is also field 12, fixed32.
// A real message nearly always has a control character in it.
function looksLikeText(text) {
  return /^[\p{L}\p{N}][\P{Cc}\t\r\n]*$/u.test(text);
}

// Every valid way to read a length-delimited field, best guess first.
export function decodeLenDelim(value) {
  if (!value.length) {
    return [decodeStringOrBytes(value)];
  }

  const choices = [];

  // TODO: Support repeated field
  const message = decodeProto(value);
  if (message.leftOver.length === 0) {
    choices.push({ type: "protobuf", value: message });
  }

  const text = decodeStringOrBytes(value);
  if (text.type === "string" && looksLikeText(text.value)) {
    choices.unshift(text);
  } else {
    choices.push(text);
  }

  if (text.type !== "bytes") {
    choices.push({ type: "bytes", value: bufferToPrettyHex(value) });
  }

  return choices;
}
