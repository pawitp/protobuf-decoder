import { fireEvent, render, screen } from "@testing-library/react";
import App from "./App";

function decode(hex) {
  fireEvent.change(screen.getByTestId("input-hex"), { target: { value: hex } });
  fireEvent.click(screen.getByTestId("decode-button"));
}

// Field 1 is "Mohan", which is also a valid embedded message
const MOHAN = "0a054d6f68616e";

describe("choosing the type of a field", () => {
  it("shows text as a string by default", () => {
    render(<App />);
    decode(MOHAN);

    expect(screen.getByLabelText("Type of field 1").value).toBe("string");
    expect(screen.getByText("Mohan")).toBeTruthy();
    expect(screen.queryByText("fixed32")).toBeNull();
  });

  it("shows the field as the chosen type", () => {
    render(<App />);
    decode(MOHAN);

    const select = screen.getByLabelText("Type of field 1");
    fireEvent.change(select, { target: { value: "protobuf" } });
    expect(screen.getByText("fixed32")).toBeTruthy();
    expect(screen.queryByText("Mohan")).toBeNull();

    fireEvent.change(select, { target: { value: "bytes" } });
    expect(screen.getByText("4d 6f 68 61 6e")).toBeTruthy();
  });

  it("has no dropdown when there is only one choice", () => {
    render(<App />);
    decode("0a02ffff");

    expect(screen.queryByLabelText("Type of field 1")).toBeNull();
    expect(screen.getByText("ff ff")).toBeTruthy();
  });

  it("forgets the choice when another message is decoded", () => {
    render(<App />);
    decode(MOHAN);
    fireEvent.change(screen.getByLabelText("Type of field 1"), {
      target: { value: "bytes" }
    });

    decode("0a084869204d6f68616e");
    expect(screen.getByLabelText("Type of field 1").value).toBe("string");
  });
});
