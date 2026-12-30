import React, { Fragment } from "react";
import { Message, Table } from "semantic-ui-react";
import { bufferToPrettyHex } from "./hexUtils";
import ProtobufDisplay, {
  splitDelimitedPartsInMessages
} from "./ProtobufDisplay";
import { TYPES } from "./protobufDecoder";
import { decodeWithSchema, hasMismatch } from "./schemaDecoder";

function RawPart(props) {
  return (
    <ProtobufDisplay
      value={{ parts: [props.part], leftOver: [] }}
      path={props.path}
    />
  );
}

function LeftOver(props) {
  return props.value.length ? (
    <p>Left over bytes: {bufferToPrettyHex(props.value)}</p>
  ) : null;
}

function getContents(row, path) {
  if (row.rows) {
    return (
      <Fragment>
        <SchemaTable rows={row.rows} path={path + "."} />
        <LeftOver value={row.leftOver} />
      </Fragment>
    );
  }
  if (row.part) {
    return <RawPart part={row.part} path={path + ":"} />;
  }
  return row.value;
}

function SchemaRow(props) {
  const { row, path } = props;
  const isDelimiter = row.part && row.part.type === TYPES.MSG_LEN_DELIMITER;
  if (isDelimiter) {
    return (
      <Table.Row>
        <Table.Cell>{row.byteRange.join("-")}</Table.Cell>
        <Table.Cell colSpan="4">
          Message length: {row.part.value} bytes
        </Table.Cell>
      </Table.Row>
    );
  }

  let type = row.type || "not in the .proto";
  if (row.mismatch) {
    type += " (does not match the bytes)";
  }
  return (
    <Table.Row error={Boolean(row.mismatch)}>
      <Table.Cell>{row.byteRange.join("-")}</Table.Cell>
      <Table.Cell>{row.index}</Table.Cell>
      <Table.Cell>{row.name}</Table.Cell>
      <Table.Cell>{type}</Table.Cell>
      <Table.Cell>{getContents(row, path)}</Table.Cell>
    </Table.Row>
  );
}

function SchemaTable(props) {
  return (
    <Table celled>
      <Table.Header>
        <Table.Row>
          <Table.HeaderCell>Byte Range</Table.HeaderCell>
          <Table.HeaderCell>Field Number</Table.HeaderCell>
          <Table.HeaderCell>Name</Table.HeaderCell>
          <Table.HeaderCell>Type</Table.HeaderCell>
          <Table.HeaderCell>Content</Table.HeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {props.rows.map((row, i) => (
          <SchemaRow key={i} row={row} path={props.path + i} />
        ))}
      </Table.Body>
    </Table>
  );
}

function SchemaDisplay(props) {
  const { value, type } = props;
  const messages = splitDelimitedPartsInMessages(value.parts).map(parts =>
    decodeWithSchema(parts, type)
  );
  const isWrong =
    value.leftOver.length > 0 || messages.some(rows => hasMismatch(rows));

  return (
    <Fragment>
      {isWrong ? (
        <Message warning>
          These bytes do not match {type.name}. Is it the right message?
        </Message>
      ) : null}
      {messages.map((rows, i) => (
        <SchemaTable key={i} rows={rows} path={`${i}/`} />
      ))}
      <LeftOver value={value.leftOver} />
    </Fragment>
  );
}

export default SchemaDisplay;
