const storageKey = "job-search-admin-settings";

interface Defaults {
  keywords: string[];
  excludeKeywords: string[];
  positiveTech: string[];
  negativeSignals: string[];
  minimumScore: number;
  allowedLanguages: string[];
  blockedLanguages: string[];
  hybridLocations: string[];
  remoteLocations: string[];
  experienceLevels: string[];
  postedWithin: string;
}

interface Settings extends Defaults {
  preferredLlm?: string;
  openaiApiKey?: string;
  anthropicApiKey?: string;
  geminiApiKey?: string;
}

interface JobLead {
  id: string | number;
  source: string;
  date_created?: string;
  status: string;
  score: number | null;
  title: string;
  company: string | null;
  location: string;
  workplace: string;
  seniority: string;
  language: string;
  url: string;
  apply_url?: string;
  is_read: boolean;
  salary: string | null;
  notes: string | null;
  is_expired?: boolean;
}

interface SearchRow {
  source: string;
  query: string;
  location: string;
  workplace: string;
  url: string;
  generated_at: string;
}

interface ImportLog {
  id: number;
  created_at: string;
  level: string;
  event: string;
  message: string;
  details: Record<string, unknown> | null;
}

const defaults: Defaults = {
  keywords: [
    "\"DevOps Engineer\"",
    "\"Site Reliability Engineer\"",
    "SRE",
    "\"Platform Engineer\"",
    "\"Cloud Engineer\"",
    "\"Azure DevOps Engineer\"",
    "\"Infrastructure Engineer\""
  ],
  excludeKeywords: [
    "\"Security Engineer\"",
    "\"Cybersecurity\"",
    "\"Application Security\"",
    "\"Product Security\"",
    "\"Security Architect\"",
    "\"IT Security\""
  ],
  positiveTech: [
    "Kubernetes",
    "Docker",
    "Terraform",
    "Ansible",
    "CI/CD",
    "GitHub Actions",
    "GitLab CI",
    "Jenkins",
    "Azure DevOps",
    "Linux",
    "Bash",
    "Python",
    "AWS",
    "Azure",
    "GCP",
    "Prometheus",
    "Grafana",
    "Helm",
    "Argo CD"
  ],
  negativeSignals: [
    "senior",
    "lead",
    "principal",
    "staff",
    "manager",
    "architect",
    "security clearance",
    "10+ years",
    "8+ years",
    "7+ years",
    "5+ years"
  ],
  minimumScore: 45,
  allowedLanguages: ["english", "hungarian", "mixed", "unknown"],
  blockedLanguages: ["other"],
  hybridLocations: [
    "Hungary",
    "Krakow Metropolitan Area",
    "Katowice Metropolitan Area",
    "Wroclaw Metropolitan Area",
    "Slovakia",
    "Romania"
  ],
  remoteLocations: ["European Union"],
  experienceLevels: ["entry", "associate"],
  postedWithin: "r604800"
};

const experienceMap: Record<string, string> = {
  internship: "1",
  entry: "2",
  associate: "3",
  "mid-senior": "4"
};

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const $input = (id: string): HTMLInputElement => document.getElementById(id) as HTMLInputElement;

const tabKey = "jobhunter_active_tab";
const viewKey = "jobhunter_lead_view";

let generatedRows: SearchRow[] = [];
let leadRows: JobLead[] = [];
let importLogs: ImportLog[] = [];
let currentView = localStorage.getItem(viewKey) || "list";
let advancedFiltersVisible = false;

function showToast(message: string): void {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  setTimeout(() => toast.classList.remove("visible"), 3000);
}

function readLines(id: string): string[] {
  return $input(id).value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function writeLines(id: string, values: string[]): void {
  $input(id).value = values.join("\n");
}

function loadSettings(): Settings {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "{}") as Partial<Settings>;
  return { ...defaults, ...saved };
}

async function saveSettingsToStorage(): Promise<void> {
  const settings = readSettingsFromForm();
  const { preferredLlm, openaiApiKey, anthropicApiKey, geminiApiKey, ...filters } = settings;
  await apiFetch("/api/app-settings", {
    method: "PATCH",
    body: JSON.stringify({
      preferred_llm: preferredLlm,
      openai_api_key: openaiApiKey,
      anthropic_api_key: anthropicApiKey,
      gemini_api_key: geminiApiKey,
      import_filters: filters
    })
  });
  localStorage.setItem(storageKey, JSON.stringify(filters));
  showToast("Settings saved.");
}

function applySettings(settings: Settings): void {
  const llmEl = document.getElementById("preferredLlm") as HTMLSelectElement | null;
  if (llmEl) llmEl.value = settings.preferredLlm || "openai";
  const openaiEl = document.getElementById("openaiApiKey") as HTMLInputElement | null;
  if (openaiEl) openaiEl.value = settings.openaiApiKey || "";
  const anthropicEl = document.getElementById("anthropicApiKey") as HTMLInputElement | null;
  if (anthropicEl) anthropicEl.value = settings.anthropicApiKey || "";
  const geminiEl = document.getElementById("geminiApiKey") as HTMLInputElement | null;
  if (geminiEl) geminiEl.value = settings.geminiApiKey || "";

  writeLines("keywords", settings.keywords || defaults.keywords);
  writeLines("excludeKeywords", settings.excludeKeywords || defaults.excludeKeywords);
  writeLines("positiveTech", settings.positiveTech || defaults.positiveTech);
  writeLines("negativeSignals", settings.negativeSignals || defaults.negativeSignals);
  writeLines("hybridLocations", settings.hybridLocations || defaults.hybridLocations);
  writeLines("remoteLocations", settings.remoteLocations || defaults.remoteLocations);
  $input("minimumScore").value = String(settings.minimumScore ?? defaults.minimumScore);
  $input("postedWithinHours").value = String(postedWithinToHours(settings.postedWithin));

  document.querySelectorAll<HTMLInputElement>("input[name='allowedLanguage']").forEach((input) => {
    input.checked = (settings.allowedLanguages || defaults.allowedLanguages).includes(input.value);
  });
  document.querySelectorAll<HTMLInputElement>("input[name='blockedLanguage']").forEach((input) => {
    input.checked = (settings.blockedLanguages || defaults.blockedLanguages).includes(input.value);
  });

  document.querySelectorAll<HTMLInputElement>("input[name='experience']").forEach((input) => {
    input.checked = (settings.experienceLevels || defaults.experienceLevels).includes(input.value);
  });

  testConnection().catch(() => {});
}

function readSettingsFromForm(): Settings {
  const llmEl = document.getElementById("preferredLlm") as HTMLSelectElement | null;
  const openaiEl = document.getElementById("openaiApiKey") as HTMLInputElement | null;
  const anthropicEl = document.getElementById("anthropicApiKey") as HTMLInputElement | null;
  const geminiEl = document.getElementById("geminiApiKey") as HTMLInputElement | null;
  return {
    preferredLlm: llmEl ? llmEl.value : "openai",
    openaiApiKey: openaiEl ? openaiEl.value.trim() : "",
    anthropicApiKey: anthropicEl ? anthropicEl.value.trim() : "",
    geminiApiKey: geminiEl ? geminiEl.value.trim() : "",
    keywords: readLines("keywords"),
    excludeKeywords: readLines("excludeKeywords"),
    positiveTech: readLines("positiveTech"),
    negativeSignals: readLines("negativeSignals"),
    minimumScore: Number($input("minimumScore").value),
    allowedLanguages: [...document.querySelectorAll<HTMLInputElement>("input[name='allowedLanguage']:checked")].map((input) => input.value),
    blockedLanguages: [...document.querySelectorAll<HTMLInputElement>("input[name='blockedLanguage']:checked")].map((input) => input.value),
    hybridLocations: readLines("hybridLocations"),
    remoteLocations: readLines("remoteLocations"),
    experienceLevels: [...document.querySelectorAll<HTMLInputElement>("input[name='experience']:checked")].map((input) => input.value),
    postedWithin: hoursToPostedWithin($input("postedWithinHours").value)
  };
}

function postedWithinToHours(value: string): number {
  const seconds = Number(String(value || "").replace(/^r/, ""));
  if (!Number.isFinite(seconds) || seconds <= 0) return 168;
  return Math.max(1, Math.round(seconds / 3600));
}

function hoursToPostedWithin(value: string): string {
  const hours = Math.min(720, Math.max(1, Math.round(Number(value) || 168)));
  return `r${hours * 3600}`;
}

async function apiFetch(path: string, options: RequestInit = {}): Promise<unknown> {
  const response = await fetch(path, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...((options.headers as Record<string, string>) || {})
    }
  });
  const text = await response.text();
  const body = text ? (JSON.parse(text) as { error?: string }) : null;
  if (!response.ok) {
    throw new Error(body?.error || response.statusText);
  }
  return body;
}

async function loadBaseCv(): Promise<void> {
  const body = (await apiFetch("/api/base-cv")) as { content?: string } | null;
  $input("baseCv").value = body?.content || "";
}

async function saveBaseCv(): Promise<void> {
  await apiFetch("/api/base-cv", {
    method: "PATCH",
    body: JSON.stringify({ content: $input("baseCv").value })
  });
  showToast("Base CV saved.");
}

function buildLinkedInUrl({ keyword, location, workplace, settings }: { keyword: string; location: string; workplace: string; settings: Settings }): string {
  const query = [keyword, ...settings.excludeKeywords.map((term) => `NOT ${term}`)].join(" ");
  const params = new URLSearchParams({
    keywords: query,
    location,
    f_WT: workplace === "remote" ? "2" : "3",
    f_TPR: settings.postedWithin,
    f_E: settings.experienceLevels.map((level) => experienceMap[level]).filter(Boolean).join(",")
  });
  return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
}

function generateSearchRows(): void {
  const settings = readSettingsFromForm();
  const now = new Date().toISOString();
  const rows: SearchRow[] = [];

  for (const keyword of settings.keywords) {
    const query = [keyword, ...settings.excludeKeywords.map((term) => `NOT ${term}`)].join(" ");
    for (const location of settings.hybridLocations) {
      rows.push({
        source: "linkedin",
        query,
        location,
        workplace: "hybrid",
        url: buildLinkedInUrl({ keyword, location, workplace: "hybrid", settings }),
        generated_at: now
      });
    }

    for (const location of settings.remoteLocations) {
      rows.push({
        source: "linkedin",
        query,
        location,
        workplace: "remote",
        url: buildLinkedInUrl({ keyword, location, workplace: "remote", settings }),
        generated_at: now
      });
    }
  }

  generatedRows = rows;
  renderGeneratedRows();
}

function renderGeneratedRows(): void {
  $("generatedCount").textContent = `${generatedRows.length} URLs generated.`;
  $("generatedRows").innerHTML = generatedRows.map((row) => `
    <tr>
      <td>${escapeHtml(row.workplace)}</td>
      <td>${escapeHtml(row.location)}</td>
      <td>${escapeHtml(row.query)}</td>
      <td><a href="${escapeAttribute(row.url)}" target="_blank" rel="noreferrer">Open</a></td>
    </tr>
  `).join("");
}

async function saveRuns(): Promise<void> {
  if (!generatedRows.length) generateSearchRows();
  for (const row of generatedRows) {
    await apiFetch("/api/job-search-runs", {
      method: "POST",
      body: JSON.stringify(row)
    });
  }
  showToast(`Saved ${generatedRows.length} search runs.`);
}

async function testConnection(): Promise<void> {
  const status = $("connectionStatus");
  status.className = "status";
  status.textContent = "Testing...";
  try {
    await apiFetch("/api/job-leads?limit=1");
    status.classList.add("ok");
    status.textContent = "Connected";
  } catch (error) {
    status.classList.add("error");
    status.textContent = "Failed";
    showToast((error as Error).message);
  }
}

async function loadLeads(): Promise<void> {
  const refreshButton = $("loadLeads") as HTMLButtonElement;
  refreshButton.disabled = true;
  refreshButton.textContent = "Refreshing…";
  const params = new URLSearchParams({
    sort: ($("leadSort") as HTMLSelectElement).value || "-id",
    limit: String(Number(($("leadLimit") as HTMLSelectElement).value) || -1)
  });
  appendLeadFilters(params);

  try {
    leadRows = (await apiFetch(`/api/job-leads?${params.toString()}`)) as JobLead[];
    $("lastRefresh").textContent = `Updated ${new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date())}`;
    renderLeads();
  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = "Refresh";
  }
}

function appendLeadFilters(params: URLSearchParams): void {
  const textFilters: Array<[string, string]> = [
    ["leadTitleFilter", "title"],
    ["leadCompanyFilter", "company"],
    ["leadLocationFilter", "location"],
    ["leadNotesFilter", "notes"],
    ["leadSalaryFilter", "salary"],
    ["leadUrlFilter", "url"]
  ];
  for (const [inputId, field] of textFilters) {
    const value = $input(inputId).value.trim();
    if (value) params.set(field, value);
  }

  const exactFilters: Array<[string, string]> = [
    ["leadStatusFilter", "status"],
    ["leadWorkplaceFilter", "workplace"],
    ["leadSeniorityFilter", "seniority"],
    ["leadLanguageFilter", "language"]
  ];
  for (const [inputId, field] of exactFilters) {
    const value = ($(`${inputId}`) as HTMLSelectElement).value;
    if (value) params.set(field, value);
  }

  const readFilter = ($("leadReadFilter") as HTMLSelectElement).value;
  if (readFilter) params.set("is_read", readFilter === "read" ? "true" : "false");

  const expiredFilter = ($("leadExpiredFilter") as HTMLSelectElement).value;
  if (expiredFilter === "hide" || expiredFilter === "show") params.set("expired", expiredFilter);

  const scoreMin = $input("leadScoreMinFilter").value;
  const scoreMax = $input("leadScoreMaxFilter").value;
  if (scoreMin !== "") params.set("score_min", String(Number(scoreMin)));
  if (scoreMax !== "") params.set("score_max", String(Number(scoreMax)));
}

function initTabs(): void {
  const saved = localStorage.getItem(tabKey);
  const savedTab = ["leads", "searches", "import", "logs", "settings"].includes(saved || "") ? saved as string : "leads";
  activateTab(savedTab);
  if (savedTab === "leads") loadLeads().catch(() => {});
  document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset["tab"] as string;
      activateTab(tab);
      localStorage.setItem(tabKey, tab);
      if (tab === "leads" && leadRows.length === 0) {
        loadLeads().catch((error: Error) => showToast(error.message));
      }
      if (tab === "logs") loadImportLogs().catch((error: Error) => showToast(error.message));
    });
  });
}

async function loadImportLogs(): Promise<void> {
  $("logStatus").textContent = "Loading logs…";
  importLogs = (await apiFetch("/api/import-logs?limit=200")) as ImportLog[];
  renderImportLogs();
}

function renderImportLogs(): void {
  const level = ($("logLevelFilter") as HTMLSelectElement).value;
  const rows = level ? importLogs.filter((log) => log.level === level) : importLogs;
  $("logStatus").textContent = `${rows.length} log entries shown.`;
  $("logRows").innerHTML = rows.length
    ? rows.map((log) => `
      <article class="log-entry ${escapeAttribute(log.level)}">
        <div class="log-meta">
          <time datetime="${escapeAttribute(log.created_at)}">${escapeHtml(formatLogDate(log.created_at))}</time>
          <span class="log-level">${escapeHtml(log.level)}</span>
          <span>${escapeHtml(log.event.replaceAll("_", " "))}</span>
        </div>
        <p>${escapeHtml(log.message)}</p>
        ${log.details ? `<details><summary>Technical details</summary><pre>${escapeHtml(JSON.stringify(log.details, null, 2))}</pre></details>` : ""}
      </article>`).join("")
    : `<div class="empty-state">No log entries match this filter.</div>`;
}

function formatLogDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium"
  }).format(date);
}

function organizeWorkspace(): void {
  const searches = $("searchesWorkspace");
  const importer = $("importWorkspace");
  const settingsLayout = document.querySelector("#tab-settings .layout") as HTMLElement;
  [".config-panel", ".results-panel"].forEach((selector) => {
    const panel = document.querySelector(selector);
    if (panel) searches.append(panel);
  });
  [".import-panel", ".lead-panel"].forEach((selector) => {
    const panel = document.querySelector(selector);
    if (panel) importer.append(panel);
  });
  settingsLayout.classList.add("settings-layout");

  const primaryFilterIds = new Set([
    "leadSearch", "leadStatusFilter", "leadWorkplaceFilter", "leadScoreMinFilter", "leadSort"
  ]);
  document.querySelectorAll<HTMLElement>(".lead-toolbar > label").forEach((label) => {
    const field = label.querySelector("input, select") as HTMLElement | null;
    if (field && !primaryFilterIds.has(field.id)) label.classList.add("advanced-filter");
  });
}

function toggleAdvancedFilters(): void {
  advancedFiltersVisible = !advancedFiltersVisible;
  $("toggleFilters").setAttribute("aria-expanded", String(advancedFiltersVisible));
  $("toggleFilters").textContent = advancedFiltersVisible ? "Fewer filters" : "More filters";
  document.querySelectorAll<HTMLElement>(".advanced-filter").forEach((field) => {
    field.classList.toggle("visible", advancedFiltersVisible);
  });
}

const leadFilterIds = [
  "leadSearch", "leadTitleFilter", "leadCompanyFilter", "leadLocationFilter", "leadNotesFilter",
  "leadSalaryFilter", "leadUrlFilter", "leadStatusFilter", "leadReadFilter", "leadExpiredFilter",
  "leadWorkplaceFilter", "leadSeniorityFilter", "leadLanguageFilter", "leadScoreMinFilter",
  "leadScoreMaxFilter"
];

function clearLeadFilters(): void {
  leadFilterIds.forEach((id) => {
    const control = $(id) as HTMLInputElement | HTMLSelectElement;
    control.value = id === "leadExpiredFilter" ? "hide" : "";
  });
  loadLeads().catch((error: Error) => showToast(error.message));
}

function renderActiveFilters(): void {
  const filters = leadFilterIds.flatMap((id) => {
    const control = $(id) as HTMLInputElement | HTMLSelectElement;
    if (!control.value || (id === "leadExpiredFilter" && control.value === "hide")) return [];
    const label = control.closest("label")?.childNodes[0]?.textContent?.trim() || id;
    const value = control instanceof HTMLSelectElement
      ? control.selectedOptions[0]?.textContent || control.value
      : control.value;
    return [{ label, value }];
  });
  $("activeFilters").innerHTML = filters.length
    ? `<span>Active filters</span>${filters.map(({ label, value }) => `<span class="filter-chip">${escapeHtml(label)}: ${escapeHtml(value)}</span>`).join("")}`
    : "";
}

function activateTab(tabName: string): void {
  document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset["tab"] === tabName);
  });
  document.querySelectorAll<HTMLElement>(".tab-content").forEach((el) => {
    el.classList.toggle("hidden", el.id !== `tab-${tabName}`);
  });
}

function initViewToggle(): void {
  applyView(currentView);
  document.querySelectorAll<HTMLButtonElement>(".view-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentView = btn.dataset["view"] as string;
      localStorage.setItem(viewKey, currentView);
      applyView(currentView);
      renderLeads();
    });
  });
}

function applyView(view: string): void {
  document.querySelectorAll<HTMLButtonElement>(".view-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset["view"] === view);
  });
  $("leadRows").classList.toggle("grid-view", view === "grid");
}

function renderCompactCard(lead: JobLead): string {
  const scoreClass = scoreClassName(lead.score);
  const readClass = lead.is_read ? "read" : "unread";
  return `
    <article class="lead-card compact ${readClass}${lead.is_expired ? " expired" : ""}" data-id="${escapeAttribute(String(lead.id))}" data-url="${escapeAttribute(lead.url || "")}" tabindex="0" role="link" aria-label="Open ${escapeAttribute(lead.title || "job listing")}">
      <div class="lead-title-row">
        <h3>${escapeHtml(lead.title || "Untitled role")}</h3>
        <span class="score-pill ${scoreClass}">${escapeHtml(String(lead.score ?? "-"))}</span>
      </div>
      <p class="lead-meta">
        ${escapeHtml([lead.company, lead.location].filter(Boolean).join(" · ") || "—")}
      </p>
      <div class="tag-row">
        <span class="source-pill">${escapeHtml(sourceLabel(lead.source))}</span>
        ${lead.workplace ? `<span>${escapeHtml(lead.workplace)}</span>` : ""}
        ${lead.seniority ? `<span>${escapeHtml(lead.seniority)}</span>` : ""}
        ${lead.language ? `<span>${escapeHtml(lead.language)}</span>` : ""}
        ${lead.salary ? `<span class="salary-pill">${escapeHtml(lead.salary)}</span>` : ""}
        ${lead.is_expired ? `<span class="expired-badge">expired</span>` : ""}
        <span class="read-toggle" data-action="toggle-read" title="Toggle read/unread">${lead.is_read ? "read" : "unread"}</span>
      </div>
      <div class="compact-actions">
        <select data-action="status" aria-label="Status for ${escapeAttribute(lead.title || "lead")}">
          ${statusOptions(lead.status)}
        </select>
        ${renderMoreActions(lead)}
      </div>
    </article>
  `;
}

function renderLeads(): void {
  const query = normalizeText($input("leadSearch").value);
  const filtered = query
    ? leadRows.filter((lead) => normalizeText([
      lead.title,
      lead.company,
      lead.location,
      lead.workplace,
      lead.seniority,
      lead.language,
      lead.salary,
      lead.notes
    ].join(" ")).includes(query))
    : leadRows;

  const unreadCount = filtered.filter((lead) => !lead.is_read).length;
  $("leadCount").textContent = `${filtered.length} shown. ${unreadCount} unread.`;

  const badge = document.getElementById("leadsTabCount");
  if (badge) badge.textContent = filtered.length ? String(filtered.length) : "";
  $("metricVisible").textContent = String(filtered.length);
  $("metricUnread").textContent = String(unreadCount);
  $("metricShortlisted").textContent = String(filtered.filter((lead) => lead.status === "shortlisted").length);
  $("metricApplied").textContent = String(filtered.filter((lead) => lead.status === "applied").length);
  renderActiveFilters();

  $("leadRows").innerHTML = filtered.length
    ? filtered.map(currentView === "grid" ? renderCompactCard : renderLeadCard).join("")
    : `<div class="empty-state">No leads match the current filters.</div>`;
}

function renderLeadCard(lead: JobLead): string {
  const scoreClass = scoreClassName(lead.score);
  const readClass = lead.is_read ? "read" : "unread";
  const visibleNotes = displayLeadNotes(lead.notes);
  return `
    <article class="lead-card ${readClass}${lead.is_expired ? " expired" : ""}" data-id="${escapeAttribute(String(lead.id))}" data-url="${escapeAttribute(lead.url || "")}" tabindex="0" role="link" aria-label="Open ${escapeAttribute(lead.title || "job listing")}">
      <div class="lead-main">
        <div class="lead-title-row">
          <h3>${escapeHtml(lead.title || "Untitled role")}</h3>
          <span class="score-pill ${scoreClass}">${escapeHtml(String(lead.score ?? "-"))}</span>
        </div>
        <p class="lead-meta">
          ${escapeHtml([lead.company, lead.location].filter(Boolean).join(" · ") || "Company/location unknown")}
        </p>
        <div class="tag-row">
          <span class="source-pill">${escapeHtml(sourceLabel(lead.source))}</span>
          ${lead.workplace ? `<span>${escapeHtml(lead.workplace)}</span>` : ""}
          ${lead.seniority ? `<span>${escapeHtml(lead.seniority)}</span>` : ""}
          ${lead.language ? `<span>${escapeHtml(lead.language)}</span>` : ""}
          ${lead.salary ? `<span class="salary-pill">${escapeHtml(lead.salary)}</span>` : ""}
          ${lead.is_expired ? `<span class="expired-badge">expired</span>` : ""}
          <span>${lead.is_read ? "read" : "unread"}</span>
        </div>
        ${visibleNotes ? `<p class="lead-notes">${escapeHtml(truncate(visibleNotes, 260))}</p>` : ""}
      </div>
      <div class="lead-actions">
        <select data-action="status" aria-label="Status for ${escapeAttribute(lead.title || "lead")}">
          ${statusOptions(lead.status)}
        </select>
        <button type="button" class="secondary" data-action="toggle-read">
          ${lead.is_read ? "Mark unread" : "Mark read"}
        </button>
        ${renderMoreActions(lead)}
      </div>
    </article>
  `;
}

function sourceLabel(source: string): string {
  return ({
    linkedin: "LinkedIn",
    justjoinit: "Just Join IT",
    nofluffjobs: "No Fluff Jobs",
    weworkremotely: "We Work Remotely",
    eurotoptech: "EuroTopTech"
  } as Record<string, string>)[source] || source || "Unknown source";
}

function renderMoreActions(lead: JobLead): string {
  return `<details class="more-actions">
    <summary>More</summary>
    <div class="more-actions-menu">
      <button type="button" class="menu-action" data-action="generate-cv">Generate CV</button>
      ${!lead.is_expired ? `<button type="button" class="menu-action danger" data-action="mark-expired">Mark expired</button>` : ""}
    </div>
  </details>`;
}

function statusOptions(current: string): string {
  return ["new", "shortlisted", "applied", "rejected", "ignored"].map((status) => (
    `<option value="${status}"${status === current ? " selected" : ""}>${status}</option>`
  )).join("");
}

function scoreClassName(score: number | null): string {
  if (score !== null && score >= 75) return "high";
  if (score !== null && score >= 50) return "mid";
  return "low";
}

function displayLeadNotes(notes: string | null): string {
  const text = String(notes || "").trim();
  if (!text) return "";
  const marker = "Description preview:";
  const markerIndex = text.indexOf(marker);
  if (markerIndex !== -1) return text.slice(markerIndex + marker.length).trim();
  return text.replace(/^Imported from LinkedIn search run \d+:[^\n]*(\n+)?/i, "").trim();
}

async function updateLead(id: string, patch: Partial<JobLead>): Promise<void> {
  await apiFetch(`/api/job-leads/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch)
  });
  leadRows = leadRows.map((lead) => String(lead.id) === String(id) ? { ...lead, ...patch } : lead);
  renderLeads();
}

function handleLeadListChange(event: Event): void {
  const target = event.target as HTMLSelectElement;
  if (target.dataset["action"] !== "status") return;
  const card = target.closest(".lead-card") as HTMLElement;
  updateLead(card.dataset["id"] as string, { status: target.value }).catch((error: Error) => showToast(error.message));
}

function handleLeadListClick(event: Event): void {
  const target = event.target as HTMLElement;
  const action = target.dataset["action"];
  const card = target.closest(".lead-card") as HTMLElement;
  if (!card) return;
  if (!action) {
    if (target.closest("button, select, details, summary, a, input, textarea")) return;
    openLeadCard(card);
    return;
  }
  const id = card.dataset["id"] as string;
  const lead = leadRows.find((row) => String(row.id) === String(id));

  if (action === "toggle-read") {
    updateLead(id, { is_read: !lead?.is_read }).catch((error: Error) => showToast(error.message));
  } else if (action === "mark-expired") {
    updateLead(id, { is_expired: true }).catch((error: Error) => showToast(error.message));
  } else if (action === "generate-cv") {
    generateCv(id);
  }
}

function handleLeadListKeydown(event: KeyboardEvent): void {
  if (event.key !== "Enter" && event.key !== " ") return;
  const target = event.target as HTMLElement;
  if (!target.classList.contains("lead-card")) return;
  event.preventDefault();
  openLeadCard(target);
}

function openLeadCard(card: HTMLElement): void {
  const url = card.dataset["url"];
  if (url) window.open(url, "_blank", "noopener,noreferrer");
}

async function generateCv(id: string): Promise<void> {
  showToast("Generating CV... This may take a minute.");
  try {
    const response = await fetch("/generate-cv", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: id })
    });
    const body = await response.json() as { markdown?: string; filename?: string; error?: string };
    if (!response.ok) throw new Error(body.error || response.statusText);

    // Open Modal
    $input("cvMarkdown").value = body.markdown || "";
    if (body.filename) {
      const link = $("downloadPdfLink") as HTMLAnchorElement;
      link.href = `/cvs/${encodeURIComponent(body.filename)}`;
      link.style.display = "inline-block";
    } else {
      ($("downloadPdfLink") as HTMLAnchorElement).style.display = "none";
    }
    ($("cvModal") as HTMLDialogElement).showModal();

    showToast("CV generated successfully.");
  } catch (error) {
    console.error(error);
    showToast(`Error: ${(error as Error).message}`);
  }
}

// Modal handling
const closeCvModalBtn = document.getElementById("closeCvModal");
if (closeCvModalBtn) {
  closeCvModalBtn.addEventListener("click", () => {
    ($("cvModal") as HTMLDialogElement).close();
  });
}

async function saveLead(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  setLeadFormStatus("Saving lead...", "");
  const form = new FormData(event.currentTarget as HTMLFormElement);
  const url = String(form.get("url") || "").trim();
  const sourceId = sourceIdFromUrl(url) || sourceIdFromText(url);
  const scoreValue = String(form.get("score") || "").trim();
  const payload = {
    source: "linkedin",
    source_id: sourceId,
    title: String(form.get("title") || "").trim(),
    company: String(form.get("company") || "").trim() || null,
    location: String(form.get("location") || "").trim(),
    workplace: String(form.get("workplace") || "unknown"),
    seniority: String(form.get("seniority") || "unknown"),
    language: String(form.get("language") || "unknown"),
    url,
    apply_url: url,
    status: "new",
    score: scoreValue ? Number(scoreValue) : null,
    salary: String(form.get("salary") || "").trim() || null,
    is_read: false,
    notes: String(form.get("notes") || "").trim()
  };

  await apiFetch("/api/job-leads", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  (event.currentTarget as HTMLFormElement).reset();
  setLeadFormStatus("Lead saved.", "ok");
  showToast("Job lead saved.");
  await loadLeads();
}

async function detectExpired(): Promise<void> {
  const button = $("detectExpired") as HTMLButtonElement;
  button.disabled = true;
  showToast("Detecting expired listings...");
  try {
    const response = await fetch("/expire-stale-jobs", { method: "POST" });
    const body = await response.json() as { expired?: number; error?: string };
    if (!response.ok) throw new Error(body.error || response.statusText);
    showToast(`Marked ${body.expired} listing(s) as expired.`);
    await loadLeads();
  } catch (error) {
    showToast((error as Error).message);
  } finally {
    button.disabled = false;
  }
}

interface ImportSummary {
  created: number;
  salaryUpdated?: number;
  markedExpired?: number;
  skippedExpired?: number;
  parsed: number;
  skippedExisting: number;
  skippedFiltered: number;
  filterReasons?: Record<string, number>;
  failedRuns?: number;
  rateLimitedSources?: string[];
  failures?: Array<{ source: string; message: string }>;
  error?: string;
}

async function importLinkedinJobs(): Promise<void> {
  const button = $("importLinkedinJobs") as HTMLButtonElement;
  const runLimit = Number($input("importRunLimit").value) || 25;
  const maxJobsPerRun = Number($input("importJobsPerRun").value) || 25;

  setImportStatus("Importing jobs...", "");
  button.disabled = true;
  try {
    const response = await fetch("/import-linkedin-jobs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sources: [...document.querySelectorAll<HTMLInputElement>("input[name='importSource']:checked")].map((input) => input.value),
        runLimit,
        maxJobsPerRun,
        filters: {
          positiveTech: readLines("positiveTech"),
          negativeSignals: readLines("negativeSignals"),
          minimumScore: Number($input("minimumScore").value),
          allowedLanguages: [...document.querySelectorAll<HTMLInputElement>("input[name='allowedLanguage']:checked")].map((input) => input.value),
          blockedLanguages: [...document.querySelectorAll<HTMLInputElement>("input[name='blockedLanguage']:checked")].map((input) => input.value)
        }
      })
    });
    const body = await response.json() as ImportSummary;
    if (!response.ok) throw new Error(body.error || response.statusText);

    const message = [
      `Created ${body.created} job leads.`,
      body.salaryUpdated ? `Updated salaries ${body.salaryUpdated}.` : "",
      body.markedExpired ? `Marked expired ${body.markedExpired}.` : "",
      body.skippedExpired ? `Skipped already-expired ${body.skippedExpired}.` : "",
      `Parsed ${body.parsed}.`,
      `Skipped existing ${body.skippedExisting}.`,
      `Filtered ${body.skippedFiltered}.`,
      formatFilterReasons(body.filterReasons),
      body.failedRuns ? `Failed runs ${body.failedRuns}.` : ""
    ].filter(Boolean).join(" ");

    renderImportSummary(body);
    showToast(message);
    await loadLeads();
  } catch (error) {
    setImportStatus((error as Error).message, "error");
    showToast((error as Error).message);
  } finally {
    button.disabled = false;
  }
}

function renderImportSummary(summary: ImportSummary): void {
  const element = $("importStatus");
  element.className = summary.failedRuns ? "form-status import-summary error" : "form-status import-summary ok";
  element.innerHTML = `
    <div><strong>${summary.created}</strong><span>Created</span></div>
    <div><strong>${summary.parsed}</strong><span>Parsed</span></div>
    <div><strong>${summary.skippedExisting}</strong><span>Existing</span></div>
    <div><strong>${summary.skippedFiltered}</strong><span>Filtered</span></div>
    ${summary.failedRuns ? `<div><strong>${summary.failedRuns}</strong><span>Failed runs</span></div>` : ""}
    ${renderImportFailures(summary)}
  `;
}

function renderImportFailures(summary: ImportSummary): string {
  const failures = summary.failures || [];
  if (!failures.length) return "";
  const counts = new Map<string, { count: number; reasons: Set<string> }>();
  failures.forEach((failure) => {
    const source = sourceLabel(failure.source);
    const entry = counts.get(source) || { count: 0, reasons: new Set<string>() };
    entry.count += 1;
    const status = failure.message.match(/returned (\d{3})/)?.[1];
    entry.reasons.add(status === "429" ? "rate limited" : status ? `HTTP ${status}` : "request failed");
    counts.set(source, entry);
  });
  return `<p class="import-errors">${[...counts.entries()]
    .map(([source, value]) => `${escapeHtml(source)}: ${value.count} (${[...value.reasons].join(", ")})`)
    .join(" · ")}${summary.rateLimitedSources?.length ? ". Remaining requests for rate-limited sources were stopped." : ""}</p>`;
}

function setImportStatus(message: string, state: string): void {
  const element = $("importStatus");
  element.textContent = message;
  element.className = state ? `form-status ${state}` : "form-status";
}

function formatFilterReasons(filterReasons: Record<string, number> | undefined): string {
  const entries = Object.entries(filterReasons || {}).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return "";
  return `Reasons: ${entries.map(([reason, count]) => `${reason} ${count}`).join(", ")}.`;
}

function setLeadFormStatus(message: string, state: string): void {
  const element = $("leadFormStatus");
  element.textContent = message;
  element.className = state ? `form-status ${state}` : "form-status";
}

function sourceIdFromUrl(url: string): string {
  const match = url.match(/\/jobs\/view\/(\d+)/);
  return match?.[1] || "";
}

function sourceIdFromText(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `manual-${(hash >>> 0).toString(16)}`;
}

function openAll(): void {
  if (!generatedRows.length) generateSearchRows();
  for (const row of generatedRows) window.open(row.url, "_blank", "noreferrer");
}

async function copyUrls(): Promise<void> {
  if (!generatedRows.length) generateSearchRows();
  await navigator.clipboard.writeText(generatedRows.map((row) => row.url).join("\n"));
  showToast("URLs copied to clipboard.");
}

function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[char] as string));
}

function escapeAttribute(value: string): string {
  return escapeHtml(value);
}

function truncate(value: string, length: number): string {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > length ? `${text.slice(0, length - 1)}...` : text;
}

function normalizeText(value: string): string {
  return String(value || "").toLowerCase().replace(/\s+/g, " ").trim();
}

let leadFilterTimer: ReturnType<typeof setTimeout> | null = null;
function debounceLoadLeads(): void {
  if (leadFilterTimer !== null) clearTimeout(leadFilterTimer);
  leadFilterTimer = setTimeout(() => {
    loadLeads().catch((error: Error) => showToast(error.message));
  }, 300);
}

$("saveSettings").addEventListener("click", () => {
  saveSettingsToStorage().catch((error: Error) => showToast(`Settings not saved: ${error.message}`));
});
$("clearSettings").addEventListener("click", () => {
  localStorage.removeItem(storageKey);
  applySettings(defaults);
  showToast("Settings cleared.");
});
$("resetDefaults").addEventListener("click", () => applySettings(defaults));
$("testConnection").addEventListener("click", testConnection);
$("saveBaseCv").addEventListener("click", () => saveBaseCv().catch((error: Error) => showToast(error.message)));
$("generateSearches").addEventListener("click", generateSearchRows);
$("saveRuns").addEventListener("click", () => saveRuns().catch((error: Error) => showToast(error.message)));
$("openAll").addEventListener("click", openAll);
$("copyUrls").addEventListener("click", () => copyUrls().catch((error: Error) => showToast(error.message)));
$("importLinkedinJobs").addEventListener("click", importLinkedinJobs);
$("loadLeads").addEventListener("click", () => loadLeads().catch((error: Error) => showToast(error.message)));
$("detectExpired").addEventListener("click", () => detectExpired().catch((error: Error) => showToast(error.message)));
$("toggleFilters").addEventListener("click", toggleAdvancedFilters);
$("clearLeadFilters").addEventListener("click", clearLeadFilters);
$("refreshLogs").addEventListener("click", () => loadImportLogs().catch((error: Error) => showToast(error.message)));
$("logLevelFilter").addEventListener("change", renderImportLogs);
$("leadSearch").addEventListener("input", renderLeads);
[
  "leadTitleFilter",
  "leadCompanyFilter",
  "leadLocationFilter",
  "leadNotesFilter",
  "leadSalaryFilter",
  "leadUrlFilter",
  "leadScoreMinFilter",
  "leadScoreMaxFilter"
].forEach((id) => $(id).addEventListener("input", debounceLoadLeads));
[
  "leadStatusFilter",
  "leadReadFilter",
  "leadExpiredFilter",
  "leadWorkplaceFilter",
  "leadSeniorityFilter",
  "leadLanguageFilter",
  "leadSort",
  "leadLimit"
].forEach((id) => $(id).addEventListener("change", () => loadLeads().catch((error: Error) => showToast(error.message))));
$("leadRows").addEventListener("change", handleLeadListChange);
$("leadRows").addEventListener("click", handleLeadListClick);
$("leadRows").addEventListener("keydown", (event) => handleLeadListKeydown(event as KeyboardEvent));
$("leadForm").addEventListener("submit", (event) => saveLead(event as SubmitEvent).catch((error: Error) => {
  setLeadFormStatus(error.message, "error");
  showToast(error.message);
}));

async function initializeWorkspace(): Promise<void> {
  organizeWorkspace();
  applySettings(loadSettings());
  const saveButton = $("saveSettings") as HTMLButtonElement;
  saveButton.disabled = true;
  try {
    const saved = await apiFetch("/api/app-settings") as {
      preferred_llm: string | null;
      openai_api_key: string | null;
      anthropic_api_key: string | null;
      gemini_api_key: string | null;
      import_filters: Partial<Defaults> | null;
    } | null;
    if (saved) {
      applySettings({
        ...loadSettings(),
        ...saved.import_filters,
        preferredLlm: saved.preferred_llm || "openai",
        openaiApiKey: saved.openai_api_key || "",
        anthropicApiKey: saved.anthropic_api_key || "",
        geminiApiKey: saved.gemini_api_key || ""
      });
    }
  } catch (error) {
    showToast(`Could not load saved settings: ${(error as Error).message}`);
  } finally {
    saveButton.disabled = false;
  }
  generateSearchRows();
  initTabs();
  initViewToggle();
  await loadBaseCv().catch(() => {});
}

initializeWorkspace().catch((error: Error) => showToast(error.message));
