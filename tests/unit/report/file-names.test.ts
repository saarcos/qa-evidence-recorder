import { expect, it } from "vitest";
import { bugFolder, screenshotFile } from "@/core/report/file-names";

it.each([
  ["Payment fails with saved card", "01-payment-fails-with-saved-card"],
  ["Acción: ../../inválida?", "01-accion-invalida"],
  ["", "01-untitled"],
  ["支付失败", "01-untitled"],
  ["a".repeat(39) + " end", `01-${"a".repeat(39)}`],
])("names the folder of %j", (title, folder) => {
  expect(bugFolder({ title }, 0)).toBe(folder);
});

it("orders loose screenshots and shows their time", () => {
  const takenAt = new Date(2026, 0, 2, 14, 3, 5).getTime();
  expect(screenshotFile({ takenAt }, 9)).toBe("10-140305.png");
});
