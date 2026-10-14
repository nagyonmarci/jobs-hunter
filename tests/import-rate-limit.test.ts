import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../scripts/db.js", () => ({
  getAppSettings: vi.fn(async () => null),
  createJobLead: vi.fn(),
  findJobLeadByUrl: vi.fn(),
  updateJobLead: vi.fn(),
  listJobSearchRuns: vi.fn(async () =>
    [1, 2].map((id) => ({
      id,
      source: "linkedin",
      query: "DevOps Engineer",
      location: "Remote",
      workplace: "remote",
      url: `https://www.linkedin.com/jobs/search?run=${id}`
    }))
  )
}));

import { getAppSettings } from "../scripts/db.js";
import { importLinkedInJobs } from "../scripts/import-linkedin-jobs.js";

const cards = [1111111111, 2222222222]
  .map(
    (id) => `
  <li><div class="base-card" data-entity-urn="urn:li:jobPosting:${id}">
    <h3 class="base-search-card__title">DevOps Engineer</h3>
  </div></li>`
  )
  .join("");

describe("import enrichment rate limits", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("stops all remaining LinkedIn requests and reports an enrichment 429", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(cards))
      .mockResolvedValue(new Response("slow down", { status: 429 }));
    vi.stubGlobal("fetch", fetch);
    const result = await importLinkedInJobs({ dryRun: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      created: 0,
      failedRuns: 1,
      rateLimitedSources: ["linkedin"],
      failures: [{ source: "linkedin", message: expect.stringContaining("429") }]
    });
  });

  it("spaces enrichment requests as well as search requests", async () => {
    vi.useFakeTimers();
    const times: number[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        times.push(Date.now());
        return new Response(times.length === 1 ? cards : "");
      })
    );
    const result = importLinkedInJobs({ dryRun: true, runLimit: 1, requestDelayMs: 2500 });
    // Allow the real config file read to finish before advancing fake timers.
    await vi.waitFor(() => expect(times).toHaveLength(1));
    await vi.runAllTimersAsync();
    expect((await result).created).toBe(2);
    expect(times).toHaveLength(3);
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(2500);
    expect(times[2]! - times[1]!).toBeGreaterThanOrEqual(2500);
  });
});

describe("saved import filters", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(getAppSettings).mockReset();
  });

  it("uses saved filters for unattended imports and lets explicit filters override them", async () => {
    vi.mocked(getAppSettings).mockResolvedValue({
      id: 1,
      preferred_llm: null,
      openai_api_key: null,
      anthropic_api_key: null,
      gemini_api_key: null,
      import_filters: { minimumScore: 100 }
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => new Response(url.includes("/search?") ? cards : ""))
    );
    const unattended = await importLinkedInJobs({ dryRun: true, runLimit: 1 });
    expect(unattended.created).toBe(0);
    expect(unattended.filterReasons).toEqual({ score_below_minimum: 2 });

    const manual = await importLinkedInJobs({
      dryRun: true,
      runLimit: 1,
      filters: { minimumScore: 0 }
    });
    expect(manual.created).toBe(2);
  });
});
