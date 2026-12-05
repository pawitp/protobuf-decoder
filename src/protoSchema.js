import protobuf from "protobufjs";

function listMessages(namespace) {
  const messages = [];
  for (const child of namespace.nestedArray || []) {
    if (child instanceof protobuf.Type) {
      messages.push(child);
    }
    messages.push(...listMessages(child));
  }
  return messages;
}

// Reads the text of a .proto file. Throws an Error that can be shown to the user.
// Nothing is loaded from disk or network.
export function parseSchema(text) {
  const root = new protobuf.Root();
  const { imports, weakImports } = protobuf.parse(text, root, {
    keepCase: true
  });

  const messages = {};
  for (const type of listMessages(root)) {
    messages[type.fullName.replace(/^\./, "")] = type;
  }
  if (Object.keys(messages).length === 0) {
    throw new Error("no message found");
  }

  for (const file of [...(imports || []), ...(weakImports || [])]) {
    const common = protobuf.common.get(file);
    if (!common) {
      throw new Error(
        `"${file}" is imported, but importing other files is not supported`
      );
    }
    root.addJSON(common.nested);
  }
  root.resolveAll();

  return messages;
}
