import { beforeEach, expect, it, vi } from "vitest";

const browser = vi.hoisted(() => ({
  newPage: vi.fn(),
  close: vi.fn()
}));
vi.mock("puppeteer", () => ({
  default: { launch: vi.fn(async () => browser) }
}));

import { renderCvPdf } from "../scripts/render-cv-pdf.js";

beforeEach(() => vi.resetAllMocks());

it("renders Markdown headings and tables into a PDF and closes Chrome", async () => {
  const pdf = new Uint8Array([37, 80, 68, 70]);
  const page = {
    setJavaScriptEnabled: vi.fn(),
    setContent: vi.fn(),
    pdf: vi.fn(async () => pdf)
  };
  browser.newPage.mockResolvedValue(page);
  const output = await renderCvPdf(
    "# Experience\n\n| Skill | Years |\n| --- | --- |\n| Linux | 3 |"
  );
  expect(output).toBe(pdf);
  const html = page.setContent.mock.calls[0]![0] as string;
  expect(html).toContain("<h1>Experience</h1>");
  expect(html).toContain("<table>");
  expect(html).toContain("<td>Linux</td>");
  expect(page.setJavaScriptEnabled).toHaveBeenCalledWith(false);
  expect(browser.close).toHaveBeenCalledOnce();
});

it("closes Chrome when PDF rendering fails", async () => {
  browser.newPage.mockResolvedValue({
    setJavaScriptEnabled: vi.fn(),
    setContent: vi.fn(),
    pdf: vi.fn().mockRejectedValue(new Error("Print failed"))
  });
  await expect(renderCvPdf("# CV")).rejects.toThrow("Print failed");
  expect(browser.close).toHaveBeenCalledOnce();
});
