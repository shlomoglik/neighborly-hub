// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { PhoneInput } from "./PhoneInput";

function Fixture() {
  const [value, setValue] = useState("");
  return <PhoneInput aria-label="Phone" value={value} onValueChange={setValue} />;
}

afterEach(cleanup);
it("keeps partial and pasted text as typed, including edits in the middle, then formats on blur", () => {
  render(<Fixture />);
  const input = screen.getByRole("textbox", { name: "Phone" }) as HTMLInputElement;
  expect(input.type).toBe("tel");
  expect(input.inputMode).toBe("tel");
  expect(input.autocomplete).toBe("tel");
  expect(input.dir).toBe("ltr");
  act(() => input.focus());
  fireEvent.input(input, { target: { value: "05" } });
  expect(input.value).toBe("05");
  fireEvent.input(input, { target: { value: "00972 (50) 123-4567" } });
  expect(input.value).toBe("00972 (50) 123-4567");
  fireEvent.input(input, {
    target: { value: "00972 (50) 12-4567", selectionStart: 13, selectionEnd: 13 },
  });
  expect(input.selectionStart).toBe(13);
  expect(input.value).toBe("00972 (50) 12-4567");
  fireEvent.input(input, { target: { value: "00972 (50) 123-4567" } });
  act(() => input.blur());
  expect(input.value).toBe("+972 50-123-4567");
});
