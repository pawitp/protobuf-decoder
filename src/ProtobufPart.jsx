import React, { useState } from "react";
import { Table } from "semantic-ui-react";
import { TYPES, typeToString } from "./protobufDecoder";
import {
  decodeFixed32,
  decodeFixed64,
  decodeLenDelim,
  decodeVarintParts
} from "./protobufPartDecoder";
import ProtobufDisplay from "./ProtobufDisplay";

function ProtobufVarintPart(props) {
  const { value } = props;
  const decoded = decodeVarintParts(value);

  return decoded.map((d, i) => (
    <span key={i}>
      As {d.type}: {d.value}
      <br />
    </span>
  ));
}

function ProtobufStringOrBytesPart(props) {
  const { value } = props;
  return value.value;
}

function ProtobufFixed64Part(props) {
  const { value } = props;
  const decoded = decodeFixed64(value);

  return decoded.map((d, i) => (
    <span key={i}>
      As {d.type}: {d.value}
      <br />
    </span>
  ));
}

function ProtobufFixed32Part(props) {
  const { value } = props;
  const decoded = decodeFixed32(value);

  return decoded.map((d, i) => (
    <span key={i}>
      As {d.type}: {d.value}
      <br />
    </span>
  ));
}

export function ProtobufLenDelimPart(props) {
  const { choice } = props;

  return choice.type === "protobuf" ? (
    <ProtobufDisplay value={choice.value} />
  ) : (
    <ProtobufStringOrBytesPart value={choice} />
  );
}

export function getProtobufPart(part) {
  switch (part.type) {
    case TYPES.VARINT:
      return <ProtobufVarintPart value={part.value} />;
    case TYPES.FIXED64:
      return <ProtobufFixed64Part value={part.value} />;
    case TYPES.FIXED32:
      return <ProtobufFixed32Part value={part.value} />;
    case TYPES.MSG_LEN_DELIMITER:
      return "Message length: " + part.value + " bytes";
    default:
      return "Unknown type";
  }
}

function TypeSelect(props) {
  const { fieldNumber, choices, value, onChange } = props;

  return (
    <select
      aria-label={"Type of field " + fieldNumber}
      value={value}
      onChange={e => onChange(e.target.value)}
    >
      {choices.map(c => (
        <option key={c.type} value={c.type}>
          {c.type}
        </option>
      ))}
    </select>
  );
}

function ProtobufPart(props) {
  const { part } = props;
  const [selectedType, setSelectedType] = useState(null);

  let contents;
  let type;
  if (part.type === TYPES.LENDELIM) {
    const choices = decodeLenDelim(part.value);
    const choice = choices.find(c => c.type === selectedType) || choices[0];

    contents = <ProtobufLenDelimPart choice={choice} />;
    type =
      choices.length > 1 ? (
        <TypeSelect
          fieldNumber={part.index}
          choices={choices}
          value={choice.type}
          onChange={setSelectedType}
        />
      ) : (
        typeToString(part.type, choice.type)
      );
  } else {
    contents = getProtobufPart(part);
    type = typeToString(part.type);
  }

  return (
    <Table.Row>
      <Table.Cell>{part.byteRange.join("-")}</Table.Cell>
      <Table.Cell>{part.index}</Table.Cell>
      <Table.Cell>{type}</Table.Cell>
      <Table.Cell>{contents}</Table.Cell>
    </Table.Row>
  );
}

export default ProtobufPart;
