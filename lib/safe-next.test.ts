import { expect, test } from "vitest";
import { safeNext } from "./safe-next";

test("keeps same-site paths", () => {
  expect(safeNext("/listings")).toBe("/listings");
  expect(safeNext("/tools?category=garden")).toBe("/tools?category=garden");
});

test("falls back to /tools when missing", () => {
  expect(safeNext(null)).toBe("/tools");
  expect(safeNext("")).toBe("/tools");
});

test("refuses anything a browser would send to another site", () => {
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "\\\\evil.example", "javascript:alert(1)"]) {
    expect(safeNext(bad)).toBe("/tools");
  }
});
