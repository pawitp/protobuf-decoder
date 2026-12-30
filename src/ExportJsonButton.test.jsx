import { fireEvent, getByRole, render, screen } from "@testing-library/react";
import App from "./App";

function decode(hex) {
  fireEvent.change(screen.getByTestId("input-hex"), { target: { value: hex } });
  fireEvent.click(screen.getByTestId("decode-button"));
}

function toggle(testId) {
  fireEvent.click(getByRole(screen.getByTestId(testId), "checkbox"));
}

function readBlob(blob) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(blob);
  });
}

describe("Export JSON", () => {
  let blobs;
  let links;

  beforeEach(() => {
    blobs = [];
    links = [];
    URL.createObjectURL = vi.fn(blob => {
      blobs.push(blob);
      return "blob:test";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function() {
        links.push({ href: this.href, download: this.download });
      }
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function exportJson() {
    fireEvent.click(screen.getByTestId("export-json-button"));
    expect(blobs).toHaveLength(1);
    return JSON.parse(await readBlob(blobs[0]));
  }

  it("downloads the result as a pretty-printed .json file", async () => {
    render(<App />);
    expect(screen.queryByTestId("export-json-button")).toBeNull();

    decode("08 96 01");
    const json = await exportJson();

    expect(json.view).toBe("raw");
    expect(json.messages[0].fields[0].bytes).toBe("08 96 01");
    expect(blobs[0].type).toBe("application/json");
    expect(await readBlob(blobs[0])).toMatch(/^{\n {2}"view": "raw",\n/);
    expect(links).toEqual([
      { href: "blob:test", download: "protobuf-decoded.json" }
    ]);
    expect(document.querySelector("a[download]")).toBeNull();

    await new Promise(resolve => setTimeout(resolve, 0));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });

  it("exports the decoded result and not later edits to the input", async () => {
    render(<App />);
    decode("08 01");
    fireEvent.change(screen.getByTestId("input-hex"), {
      target: { value: "08 02" }
    });

    const json = await exportJson();
    expect(json.messages[0].fields[0].bytes).toBe("08 01");
  });

  it("exports the type picked in the table", async () => {
    render(<App />);
    decode("0a 02 08 01");
    fireEvent.change(screen.getByLabelText("Type of field 1"), {
      target: { value: "bytes" }
    });

    const json = await exportJson();
    expect(json.messages[0].fields[0].selected).toBe("bytes");
  });

  it("exports names and values with a .proto file", async () => {
    render(<App />);
    toggle("use-schema-checkbox");
    fireEvent.change(screen.getByTestId("input-proto"), {
      target: {
        value: 'syntax = "proto3"; message M { int64 id = 1; string name = 2; }'
      }
    });
    decode("08 96 01 12 01 61");

    const json = await exportJson();
    expect(json).toMatchObject({ view: "schema", message: "M" });
    expect(json.messages[0].fields.map(f => [f.name, f.value])).toEqual([
      ["id", "150"],
      ["name", "a"]
    ]);
  });

  it("is not offered for a diff, and compare mode still works", async () => {
    render(<App />);
    toggle("diff-mode-checkbox");
    fireEvent.change(screen.getByTestId("input-hex-b"), {
      target: { value: "08 02" }
    });
    decode("08 01");

    screen.getByText("Diff");
    expect(screen.queryByTestId("export-json-button")).toBeNull();

    toggle("diff-mode-checkbox");
    screen.getByText("Result");
    const json = await exportJson();
    expect(json.messages[0].fields[0].bytes).toBe("08 01");
  });
});
