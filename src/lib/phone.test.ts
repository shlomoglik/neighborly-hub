import { expect, it } from "vitest";
import { normalizeContactPhone, phoneSearchDigits } from "./phone";

it.each(["050 123 4567", "+972 (50) 123-4567", "00972 50 123 4567", "(050) 123-4567"])(
  "normalizes %s to the same Israeli number",
  (value) => {
    expect(normalizeContactPhone(value)).toEqual({
      canonical: "+972501234567",
      display: "+972 50-123-4567",
    });
  },
);

it("preserves zeros in explicit international numbers", () => {
  expect(normalizeContactPhone("+39 02 1234 5678")).toEqual({
    canonical: "+390212345678",
    display: "+39 02 1234 5678",
  });
  expect(normalizeContactPhone("001 (202) 555-0101")?.canonical).toBe("+12025550101");
});

it.each([
  "",
  "05",
  "+",
  "00",
  "-----",
  "501234567",
  "972501234567",
  "555-0101",
  "+999 123456789",
  "call 0501234567",
  "0501234567 x123",
])("rejects partial, ambiguous, or invalid input %j", (value) =>
  expect(normalizeContactPhone(value)).toBeNull(),
);

it("produces equivalent digit fragments for searchable legacy and canonical records", () => {
  expect(phoneSearchDigits("050-123")).toEqual(["050123", "97250123"]);
  expect(phoneSearchDigits("00972 (50) 123-4567")).toEqual([
    "00972501234567",
    "972501234567",
    "0501234567",
  ]);
  expect(phoneSearchDigits("1a")).toEqual([]);
});
