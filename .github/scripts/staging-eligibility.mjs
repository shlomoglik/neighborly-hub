import { appendFile, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { analyze, SOFT_LIMIT } from "./pr-size.mjs";

const MAX_FILES = 30;
const REQUIRED_JOBS = ["verify", "database", "Pilot browser journey"];
// Start with one UI slice. Unknown files, even otherwise legitimate UI files, are out of scope.
const ALLOWED_PATHS = new Set([
  "src/features/directory/ResidentDirectory.tsx",
  "src/features/directory/ResidentDirectory.test.tsx",
  "src/features/directory/ResidentDirectory.stories.tsx",
  "src/lib/i18n/dictionary.ts",
  "docs/household-navigation.md",
]);

const blocked = (...reasons) => ({ eligible: false, reasons });

function matchesSnapshot(pr, expected) {
  return (
    pr?.number === expected.number &&
    pr.state === "open" &&
    pr.draft === false &&
    pr.base?.ref === "staging" &&
    pr.base?.repo?.full_name === expected.repository &&
    pr.head?.repo?.full_name === expected.repository &&
    pr.base?.sha === expected.base &&
    pr.head?.sha === expected.head
  );
}

export async function assess({ expected, jobs, github }) {
  const reasons = REQUIRED_JOBS.filter((name) => jobs[name] !== "success").map(
    (name) => `Required CI job did not pass: ${name}.`,
  );

  try {
    const path = `/repos/${expected.repository}/pulls/${expected.number}`;
    const initial = await github(path);
    if (!matchesSnapshot(initial, expected)) {
      return blocked(
        ...reasons,
        "PR is no longer the same open, non-draft, same-repo Staging candidate.",
      );
    }
    if (initial.mergeable !== true) reasons.push("GitHub has not confirmed mergeability.");
    const staging = `/repos/${expected.repository}/git/ref/heads/staging`;
    if ((await github(staging)).object?.sha !== expected.base) {
      return blocked(...reasons, "Staging has moved; update the branch and rerun CI.");
    }
    if (
      !Number.isSafeInteger(initial.changed_files) ||
      initial.changed_files < 1 ||
      initial.changed_files > MAX_FILES
    ) {
      return blocked(...reasons, `Expected between 1 and ${MAX_FILES} changed files.`);
    }
    const files = await github(`${path}/files?per_page=100`);
    if (
      !Array.isArray(files) ||
      files.length !== initial.changed_files ||
      !files.every(
        (file) =>
          typeof file?.filename === "string" &&
          Number.isSafeInteger(file.additions) &&
          file.additions >= 0 &&
          Number.isSafeInteger(file.deletions) &&
          file.deletions >= 0,
      ) ||
      new Set(files.map((file) => file.filename)).size !== files.length
    ) {
      return blocked(...reasons, "GitHub did not return a complete and valid changed-file list.");
    }
    if (
      files.some(
        (file) =>
          !ALLOWED_PATHS.has(file.filename) ||
          file.previous_filename ||
          !["added", "modified"].includes(file.status) ||
          typeof file.patch !== "string",
      )
    ) {
      reasons.push("The diff includes a path or change type outside the pilot allowlist.");
    }
    const { totalEffectiveLOC } = analyze(files);
    if (totalEffectiveLOC > SOFT_LIMIT) {
      reasons.push(`Effective LOC exceeds the pilot limit (${SOFT_LIMIT}).`);
    }
    const latest = await github(path);
    if (
      !matchesSnapshot(latest, expected) ||
      latest.changed_files !== initial.changed_files ||
      (await github(staging)).object?.sha !== expected.base
    ) {
      return blocked(
        ...reasons,
        "PR or Staging changed during evaluation; rerun on the current revision.",
      );
    }
    if (latest.mergeable !== true && initial.mergeable === true) {
      reasons.push("GitHub no longer confirms mergeability.");
    }
    return { eligible: reasons.length === 0, reasons, totalEffectiveLOC };
  } catch {
    // Never publish GitHub payloads or credentials; missing evidence must not produce eligibility.
    return blocked(...reasons, "GitHub evidence could not be verified.");
  }
}

export function render(result) {
  const verdict = result.eligible ? "Eligible under dry-run policy" : "Blocked";
  const size =
    result.totalEffectiveLOC === undefined
      ? ""
      : `\nEffective LOC: ${result.totalEffectiveLOC} / ${SOFT_LIMIT}.\n`;
  const reasons = result.reasons.map((reason) => `- ${reason}`).join("\n");
  return `## Staging eligibility (dry run): ${verdict}\n\nNo merge or deployment was requested. This report is advisory.\n${size}\n${reasons}\n`;
}

async function main(env) {
  const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, "utf8"));
  const expected = {
    repository: env.GITHUB_REPOSITORY,
    number: event.number,
    base: event.pull_request?.base?.sha,
    head: event.pull_request?.head?.sha,
  };
  const github = async (path) => {
    const response = await fetch(new URL(path, env.GITHUB_API_URL), {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("GitHub API unavailable");
    return response.json();
  };
  const result = await assess({
    expected,
    jobs: {
      verify: env.VERIFY_RESULT,
      database: env.DATABASE_RESULT,
      "Pilot browser journey": env.PILOT_RESULT,
    },
    github,
  });
  await appendFile(env.GITHUB_STEP_SUMMARY, render(result));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.env);
}
