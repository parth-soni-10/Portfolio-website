#!/usr/bin/env node
/**
 * Check the workflow files against the files they call.
 *
 *   node tools/check-workflows.mjs
 *
 * A workflow is the one part of this repository that nothing parses until it
 * runs. `Refresh snapshots` failed on four Monday mornings in a row (25 Oct,
 * 1, 8, 15 Nov 2026) with
 *
 *   Error: Cannot find module '.../tools/refresh-snapshots.mjs'
 *
 * because its step named a single combined tool that was never written. No
 * check in the repository could have said so: the workflows are YAML that
 * GitHub reads, not code that Node parses, and their first reader was the
 * schedule. This closes that gap. It reads every file in .github/workflows/ and
 * requires:
 *
 *   - every `node <path>` a workflow runs to exist in the repository;
 *   - every `npm run <script>` a workflow runs to be a script in package.json,
 *     with a file behind it;
 *   - every tool a workflow runs to be syntax-checked (`node --check`) in
 *     check.yml, so a tool that only a scheduled job runs is still parsed
 *     before a merge rather than after a failure;
 *   - every `cron:` to be five fields, and every schedule to be printed, so a
 *     schedule that cannot fire is visible here and not only in the Actions tab.
 *
 * Comment lines are skipped: a comment describes a call, it does not make one.
 *
 * No dependencies and no network. Exit 1 names the file, the line and the
 * reason; exit 0 prints the schedules it read.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url);
const DIR = new URL('.github/workflows/', ROOT);
const exists = (path) => existsSync(new URL(path, ROOT));

const pkg = JSON.parse(readFileSync(new URL('package.json', ROOT), 'utf8'));
const scripts = pkg.scripts ?? {};
const files = readdirSync(DIR).filter((name) => /\.ya?ml$/.test(name)).sort();
const CHECK = readFileSync(new URL('check.yml', DIR), 'utf8');

/** The files check.yml syntax-checks, which is what "parsed before a merge" means here. */
const parsed = new Set(
  [...CHECK.matchAll(/\bnode\s+--check\s+(\S+\.mjs)\b/g)].map((m) => m[1]),
);

const problems = [];
/** tool path → "file:line" of the first workflow that runs it. */
const ran = new Map();
/** { file, cron } for every schedule, printed whether or not anything is wrong. */
const schedules = [];

function run(file, line, target) {
  if (!exists(target)) {
    problems.push(`${file}:${line} runs ${target}, which is not in the repository`);
    return;
  }
  if (!ran.has(target)) ran.set(target, `${file}:${line}`);
}

for (const file of files) {
  const lines = readFileSync(new URL(file, DIR), 'utf8').split('\n');
  lines.forEach((line, index) => {
    const at = index + 1;
    if (/^\s*#/.test(line)) return;

    for (const m of line.matchAll(/\bnode\s+(?:--check\s+)?([\w./-]+\.mjs)\b/g)) {
      run(file, at, m[1]);
    }

    for (const m of line.matchAll(/npm\s+run\s+(?:--silent\s+)?([\w:.-]+)/g)) {
      const script = m[1];
      if (!(script in scripts)) {
        problems.push(`${file}:${at} runs npm script "${script}", which package.json does not have`);
        continue;
      }
      for (const c of scripts[script].matchAll(/\bnode\s+([\w./-]+\.mjs)\b/g)) run(file, at, c[1]);
    }

    const cron = line.match(/^\s*-\s*cron:\s*['"]?([^'"#]+?)['"]?\s*$/);
    if (cron) {
      const fields = cron[1].trim().split(/\s+/);
      if (fields.length !== 5) {
        problems.push(`${file}:${at} has a cron of ${fields.length} fields ("${cron[1].trim()}"), not 5`);
      }
      schedules.push({ file, cron: cron[1].trim() });
    }
  });
}

/* A tool that only a workflow runs is a tool no pull request parses unless
   check.yml names it. That is how a file can be deleted while a step keeps
   calling it: one list is updated, the other is only discovered on a Monday. */
for (const [tool, where] of ran) {
  if (!parsed.has(tool)) {
    problems.push(`${where} runs ${tool}, which check.yml does not syntax-check — add node --check ${tool}`);
  }
}

if (problems.length) {
  console.error('✗ the workflows and the repository disagree:');
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(`\n  ${problems.length} problem(s).`);
  process.exitCode = 1;
} else {
  console.log(`✓ ${files.length} workflow(s) run only files this repository has, and check.yml parses them`);
  console.log(`  ${ran.size} tool(s) named by a workflow, all syntax-checked`);
  for (const { file, cron } of schedules) console.log(`  ${file}: ${cron} (minute, hour, day, month, weekday — UTC)`);
}
