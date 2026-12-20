import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import {
  fetchAnalysisSources,
  renderAnalysisHtml,
  refreshAnalysis,
  MAX_READ_AGE_DAYS,
  READ_REFRESH_DAYS,
} from "../tools/refresh-analysis.mjs";
import { readableDate } from "../tools/site-meta.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFile(join(root, name), "utf8");

const monthlyCsv = `month,label,abu_dhabi,abuja,ankara,new_delhi_file_growth,total
2026-01,January 2026,0,100,0,0,100
2026-02,February 2026,0,200,0,0,200
2026-03,March 2026,0,300,0,0,300
`;

const officeCsv = `office,slug,latest_report_date,decisions,approved,refused,approval_rate
New Delhi,new-delhi,2026-03-17,1000,836,164,83.6%
Beijing,beijing,2026-03-15,1000,830,170,83.0%
Abu Dhabi,abu-dhabi,2026-03-18,200,135,65,67.5%
Abuja,abuja,2026-03-13,100,40,60,40.0%
Ankara,ankara,2026-03-13,110,88,22,80.0%
Dublin,dublin,2026-03-18,500,315,185,63.0%
`;

const watchlist = [
  { Name: "A", Year: "2024", Screentime: "60", Type: "Movie", Month: "January", "Watch Date": "01-Jan-24", "Details/Genre": "Drama" },
  { Name: "B", Year: "2025", Screentime: "120", Type: "Show", Month: "February", "Watch Date": "02-Feb-25", "Details/Genre": "Comedy" },
  { Name: "C", Year: "2026", Screentime: "90", Type: "Movie", Month: "March", "Watch Date": "11-Mar-26", "Details/Genre": "Drama" },
  { Name: "D", Year: "2027", Screentime: "0", Type: "Movie", Month: "January", "Watch Date": "01-Jan-27", "Details/Genre": "Drama" },
];

const terralens = {
  period_start: 1980,
  period_end: 2025,
  variables: [
    { variable_id: "t2m", tested: 259, significant: 219, increasing: 218, decreasing: 1, not_significant: 40 },
    { variable_id: "qv2m", tested: 259, significant: 219, increasing: 217, decreasing: 2, not_significant: 40 },
    { variable_id: "lwgab", tested: 259, significant: 243, increasing: 242, decreasing: 1, not_significant: 16 },
    { variable_id: "aerosol", tested: 259, significant: 141, increasing: 40, decreasing: 101, not_significant: 118 },
  ],
};

const rbi = {
  records: [
    { iso: "2026-10-23", usd_inr: 94.7113, total_usd: 719748 },
    { iso: "2026-10-30", usd_inr: 95.1524, total_usd: 717056 },
    { iso: "2026-11-06", usd_inr: 93.5, total_usd: 710000 },
  ],
};

const fixtures = {
  monthlyVolume: monthlyCsv,
  officeSummary: officeCsv,
  lastUpdated: { report: "2026-03-18" },
  watchlist,
  terralens,
  rbi,
};

const parts = {
  monthlyVolume: "monthly-volume.csv",
  officeSummary: "office-summary.csv",
  lastUpdated: "last-updated.json",
  watchlist: "watchlist",
  terralens: "top26/trends/summary.json",
  rbi: "forex-weekly.json",
};

function respond(body, { status = 200, ok = status >= 200 && status < 300 } = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return { ok, status, text: async () => text };
}

function makeFetch(overrides = {}) {
  return async (url) => {
    const key = Object.keys(parts).find((name) => url.includes(parts[name]));
    if (!key) throw new Error(`unexpected source URL in test: ${url}`);
    if (Object.hasOwn(overrides, key)) {
      const override = overrides[key];
      if (override instanceof Error) throw override;
      if (override && typeof override === "object" && !Array.isArray(override) && "status" in override) {
        return respond(override.body ?? "", { status: override.status });
      }
      return respond(override);
    }
    return respond(fixtures[key]);
  };
}

async function baselinePage(readOn = "2026-03-20") {
  const chrome = await read("analysis/index.html");
  const data = await fetchAnalysisSources(makeFetch());
  return renderAnalysisHtml(chrome, data, readOn);
}

test("analysis refresh: no change means no write and no commit", async () => {
  const dir = await mkdtemp(join(tmpdir(), "analysis-refresh-noop-"));
  try {
    const pagePath = join(dir, "index.html");
    const baseline = await baselinePage("2026-03-20");
    await writeFile(pagePath, baseline);
    const writes = [];
    const result = await refreshAnalysis({
      pagePath,
      fetchImpl: makeFetch(),
      today: "2026-03-20",
      writer: async (...args) => writes.push(args),
    });
    assert.equal(result.changed, false, "same figures and fresh date are not a change");
    assert.equal(result.dataChanged, false);
    assert.equal(result.dateUpdated, false);
    assert.equal(writes.length, 0, "no writer call, so the workflow has nothing to stage or commit");
    assert.equal(await readFile(pagePath, "utf8"), baseline);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("analysis refresh: a near-stale read date moves from a real fetch without changing figures", async () => {
  const dir = await mkdtemp(join(tmpdir(), "analysis-refresh-date-"));
  try {
    const pagePath = join(dir, "index.html");
    await writeFile(pagePath, await baselinePage("2026-03-20"));
    const today = "2026-04-15"; // 26 days later: inside the 30-day guard, past the 22-day refresh
    assert.ok(READ_REFRESH_DAYS < 30);
    const result = await refreshAnalysis({ pagePath, fetchImpl: makeFetch(), today });
    assert.equal(result.changed, true);
    assert.equal(result.dataChanged, false, "the figures did not move");
    assert.equal(result.dateUpdated, true);
    assert.equal(result.readOn, today);
    const next = await readFile(pagePath, "utf8");
    assert.ok(next.includes(`"dateModified": "${today}"`));
    const captions = [...next.matchAll(/<figcaption>([\s\S]*?)<\/figcaption>/g)];
    assert.equal(captions.length, 5);
    for (const caption of captions) {
      assert.ok(caption[1].includes(readableDate(today)), "every source note carries the new real read date");
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("analysis refresh: an unreachable or junk source writes nothing", async () => {
  const cases = [
    ["HTTP 503", { officeSummary: { status: 503, body: "down" } }, /office summary CSV answered HTTP 503/],
    ["network error", { rbi: new Error("connection refused") }, /RBI weekly JSON could not be fetched/],
    ["not JSON", { terralens: "not json at all" }, /TerraLens summary did not answer JSON/],
    ["mismatched totals", { monthlyVolume: monthlyCsv.replace(",300\n", ",301\n") }, /total does not match its office columns/],
  ];
  for (const [label, overrides, pattern] of cases) {
    const dir = await mkdtemp(join(tmpdir(), "analysis-refresh-bad-"));
    try {
      const pagePath = join(dir, "index.html");
      const baseline = await baselinePage("2026-03-20");
      await writeFile(pagePath, baseline);
      const writes = [];
      await assert.rejects(
        () =>
          refreshAnalysis({
            pagePath,
            fetchImpl: makeFetch(overrides),
            today: "2026-04-15",
            writer: async (...args) => writes.push(args),
          }),
        pattern,
        `${label}: names the failed source`,
      );
      assert.equal(writes.length, 0, `${label}: no write call`);
      assert.equal(await readFile(pagePath, "utf8"), baseline, `${label}: the last good page is unchanged`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

test("a weekly read-date refresh fits inside the 30-day freshness guard", () => {
  // Worst case with a weekly run: the last run before the threshold was at
  // READ_REFRESH_DAYS - 1 days, so the next run is up to 6 days later.
  const oldestAtRefresh = READ_REFRESH_DAYS + 6;
  assert.ok(oldestAtRefresh <= MAX_READ_AGE_DAYS, `oldest read date at a refresh is ${oldestAtRefresh} days, guard is ${MAX_READ_AGE_DAYS}`);
  assert.ok(MAX_READ_AGE_DAYS - oldestAtRefresh >= 1, "at least one day of margin");
});

test("the refresh workflow runs weekly on Sunday, can be dispatched, and commits only changed tracked files as Parth Soni", async () => {
  const workflow = await read(".github/workflows/refresh-snapshots.yml");
  const crons = [...workflow.matchAll(/cron:\s*["']([^"']+)["']/g)].map((match) => match[1].trim());
  assert.deepEqual(crons, ["0 6 * * 0"], "one weekly run on Sunday at 06:00 UTC");
  assert.doesNotMatch(workflow, /cron:\s*["']0 \*\/6 \* \* \*["']/, "not every six hours");
  const [minute, hour, day, month, weekday] = crons[0].split(/\s+/);
  assert.equal(minute, "0");
  assert.equal(hour, "6");
  assert.equal(day, "*", "every Sunday of the month, not one date");
  assert.equal(month, "*");
  assert.equal(weekday, "0", "Sunday, not another day");
  assert.match(workflow, /workflow_dispatch:\s*\{\}/, "manual runs are enabled");
  assert.match(workflow, /permissions:\s*\n\s*contents:\s*write/, "uses the repository token with contents: write");
  assert.match(workflow, /git config user\.name "Parth Soni"/);
  assert.match(workflow, /git config user\.email "76111886\+parth-soni-10@users\.noreply\.github\.com"/);
  assert.doesNotMatch(workflow, /github-actions\[bot\]|Freebuff/);
  for (const tool of [
    "tools/refresh-charts.mjs",
    "tools/snapshot-dashboard-fallback.mjs",
    "tools/snapshot-medium-fallback.mjs",
    "tools/refresh-analysis.mjs",
    "tools/build-projects.mjs",
    "tools/build-proof.mjs",
    "tools/build-cv.mjs",
    "tools/build-sitemap.mjs",
  ]) {
    assert.ok(workflow.includes(`node ${tool}`), `workflow runs ${tool}`);
  }
  for (const check of [
    "node tools/refresh-charts.mjs --check",
    "node tools/refresh-analysis.mjs --check",
    "node tools/snapshot-dashboard-fallback.mjs --check",
    "node tools/snapshot-medium-fallback.mjs --check",
    "node tools/build-projects.mjs --check",
    "node tools/build-proof.mjs --check",
    "node tools/build-cv.mjs --check",
    "node tools/build-sitemap.mjs --check",
    "node --test tests/analysis-freshness.test.mjs",
  ]) {
    assert.ok(workflow.includes(check), `workflow runs ${check}`);
  }
  assert.match(workflow, /git add -u/, "stages only tracked files");
  assert.match(workflow, /git diff --cached --quiet/, "detects the no-change path");
  const noChange = workflow.indexOf("git diff --cached --quiet");
  const commit = workflow.indexOf("git commit");
  assert.ok(noChange > 0 && commit > noChange, "the quiet-diff exit comes before any commit");
  assert.match(workflow.slice(noChange, commit), /exit 0/, "no changes exit cleanly without committing");
});
