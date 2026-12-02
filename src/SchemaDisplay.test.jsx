import {
  fireEvent,
  getByRole,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import App from "./App";

const PROTO =
  'syntax = "proto3"; package hello; message HelloRequest { string name = 1; string place = 2; } message HelloReply { int32 code = 1; }';
const HEX = "0a054d6f68616e120c416b6b6979616d7061747479";

function decode(hex) {
  fireEvent.change(screen.getByTestId("input-hex"), { target: { value: hex } });
  fireEvent.click(screen.getByTestId("decode-button"));
}

function openSchema() {
  fireEvent.click(
    getByRole(screen.getByTestId("use-schema-checkbox"), "checkbox")
  );
}

function pasteProto(text) {
  fireEvent.change(screen.getByTestId("input-proto"), {
    target: { value: text }
  });
}

describe("decoding with a .proto file", () => {
  it("shows names and values", () => {
    render(<App />);
    openSchema();
    pasteProto(PROTO);
    decode(HEX);

    const rows = screen.getByRole("table").rows;
    const cells = i => [...rows[i].cells].map(c => c.textContent);
    expect(cells(1)).toEqual(["0-7", "1", "name", "string", "Mohan"]);
    expect(cells(2)).toEqual(["7-21", "2", "place", "string", "Akkiyampatty"]);
  });

  it("warns when the chosen message does not match", () => {
    render(<App />);
    openSchema();
    pasteProto(PROTO);
    decode(HEX);
    expect(screen.queryByText(/do not match/)).toBeNull();

    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "hello.HelloReply" }
    });
    expect(screen.getByText(/do not match HelloReply/)).toBeTruthy();
    expect(screen.getByText("not in the .proto")).toBeTruthy();
  });

  it("shows an error for a broken proto and still decodes without it", () => {
    render(<App />);
    openSchema();
    pasteProto("message A {");
    decode(HEX);

    expect(screen.getByTestId("proto-error").textContent).toMatch(
      /Cannot read the .proto file: unexpected end/
    );
    expect(screen.queryByText("Name")).toBeNull();
    expect(screen.getByText("Akkiyampatty")).toBeTruthy();
  });

  it("shows each message of length delimited input", () => {
    render(<App />);
    openSchema();
    pasteProto('syntax = "proto3"; message M { int32 a = 1; }');
    fireEvent.click(
      getByRole(screen.getByTestId("parse-delimited-checkbox"), "checkbox")
    );
    decode("020801020802");

    expect(screen.getAllByRole("table").length).toBe(2);
    expect(screen.getAllByText("Message length: 2 bytes").length).toBe(2);
  });

  it("reads an uploaded file", async () => {
    render(<App />);
    openSchema();
    fireEvent.change(document.querySelector("#proto-input-button"), {
      target: { files: [{ text: async () => PROTO }] }
    });
    await waitFor(() => screen.getByLabelText("Message"));
    expect(screen.getByTestId("input-proto").value).toBe(PROTO);
  });

  it("goes back to the normal result when turned off", () => {
    render(<App />);
    openSchema();
    pasteProto(PROTO);
    decode(HEX);
    openSchema();
    expect(screen.queryByText("Name")).toBeNull();
  });
});
