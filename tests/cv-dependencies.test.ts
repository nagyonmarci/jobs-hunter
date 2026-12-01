import { expect, it } from "vitest";

it("loads the real CV generation dependencies", async () => {
  const { processCvGeneration } = await import("../scripts/generate-cv.js");
  expect(typeof processCvGeneration).toBe("function");
});
