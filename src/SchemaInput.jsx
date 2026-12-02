import React, { Fragment } from "react";
import { Form, Input, Message, TextArea } from "semantic-ui-react";

function SchemaInput(props) {
  const {
    text,
    onTextChange,
    messages,
    error,
    message,
    onMessageChange
  } = props;

  const onFile = async e => {
    const file = (e.target.files || [])[0];
    if (file) {
      onTextChange(await file.text());
    }
  };

  return (
    <Fragment>
      <Form.Group>
        <TextArea
          placeholder="Paste a .proto file. It stays in your browser."
          value={text}
          onChange={e => onTextChange(e.target.value)}
          data-testid="input-proto"
        />
        <Input
          action={{
            icon: "upload",
            className: "file-button-provider-icon",
            "aria-label": "Upload a .proto file",
            onClick: () => document.querySelector("#proto-input-button").click()
          }}
          input={{ id: "proto-input-button", hidden: true, accept: ".proto" }}
          onChange={onFile}
          type="file"
        />
      </Form.Group>
      {error ? (
        <Message negative data-testid="proto-error">
          Cannot read the .proto file: {error}
        </Message>
      ) : null}
      {messages.length ? (
        <Form.Field>
          <label htmlFor="proto-message">Message</label>
          <select
            id="proto-message"
            value={message}
            onChange={e => onMessageChange(e.target.value)}
          >
            {messages.map(name => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </Form.Field>
      ) : null}
    </Fragment>
  );
}

export default SchemaInput;
