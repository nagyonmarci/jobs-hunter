import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../scripts/db.js", () => ({
  getJobLead: vi.fn(),
  updateJobLead: vi.fn(),
  getAppSettings: vi.fn(),
  getBaseCv: vi.fn()
}));
const pdfMock = vi.hoisted(() =>
  vi.fn<() => Promise<{ filename: string; content: Buffer } | undefined>>()
);
vi.mock("md-to-pdf", () => ({ mdToPdf: pdfMock }));
vi.mock("puppeteer", () => ({ default: { launch: vi.fn() } }));
vi.mock("node:fs/promises", () => ({
  default: { mkdir: vi.fn(), writeFile: vi.fn() }
}));
vi.mock("openai", () => ({
  OpenAI: class {
    chat = {
      completions: {
        create: async () => ({
          choices: [{ message: { content: "# Tailored CV" } }]
        })
      }
    };
  }
}));

import fs from "node:fs/promises";
import { getJobLead, getAppSettings, getBaseCv, updateJobLead } from "../scripts/db.js";
import { processCvGeneration } from "../scripts/generate-cv.js";

describe("CV PDF generation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getJobLead).mockResolvedValue({
      id: 7,
      description: "Cloud engineer with Linux experience",
      generated_cv: "# Previous CV",
      generated_cv_pdf: "previous.pdf"
    } as NonNullable<Awaited<ReturnType<typeof getJobLead>>>);
    vi.mocked(getAppSettings).mockResolvedValue({
      id: 1,
      preferred_llm: "openai",
      openai_api_key: "test-only",
      anthropic_api_key: null,
      gemini_api_key: null,
      import_filters: null
    });
    vi.mocked(getBaseCv).mockResolvedValue({ id: 1, content: "Linux experience" });
  });

  it("propagates PDF errors and leaves the previous CV record untouched", async () => {
    pdfMock.mockRejectedValue(new Error("Chrome failed to launch"));
    await expect(processCvGeneration("7")).rejects.toThrow("Chrome failed to launch");
    expect(updateJobLead).not.toHaveBeenCalled();
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it("rejects an empty PDF result instead of reporting success", async () => {
    pdfMock.mockResolvedValue(undefined);
    await expect(processCvGeneration("7")).rejects.toThrow("PDF generation did not produce");
    expect(updateJobLead).not.toHaveBeenCalled();
  });

  it("saves a successful PDF before updating the lead", async () => {
    const content = Buffer.from("test-pdf");
    pdfMock.mockResolvedValue({ filename: "", content });
    await expect(processCvGeneration("7")).resolves.toEqual({
      success: true,
      markdown: "# Tailored CV",
      filename: "cv-7.pdf"
    });
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/data\/cvs\/cv-7\.pdf$/),
      content
    );
    expect(updateJobLead).toHaveBeenCalledWith(7, {
      generated_cv: "# Tailored CV",
      generated_cv_pdf: "cv-7.pdf"
    });
  });

  it("propagates disk errors without replacing the previous CV record", async () => {
    pdfMock.mockResolvedValue({ filename: "", content: Buffer.from("test-pdf") });
    vi.mocked(fs.writeFile).mockRejectedValue(new Error("Disk full"));
    await expect(processCvGeneration("7")).rejects.toThrow("Disk full");
    expect(updateJobLead).not.toHaveBeenCalled();
  });
});
