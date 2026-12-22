import assert from "node:assert/strict";
import test from "node:test";
import { assess, render } from "./staging-eligibility.mjs";

const expected = { repository: "owner/repo", number: 123, base: "base", head: "head" };
const jobs = { verify: "success", database: "success", "Pilot browser journey": "success" };
const pr = {
  number: 123,
  state: "open",
  draft: false,
  mergeable: true,
  base: { ref: "staging", repo: { full_name: expected.repository }, sha: expected.base },
  head: { repo: { full_name: expected.repository }, sha: expected.head },
  changed_files: 1,
};
const file = {
  filename: "src/features/directory/ResidentDirectory.tsx",
  status: "modified",
  additions: 400,
  deletions: 0,
  patch: "@@",
};

function evaluate({
  snapshots = [pr, pr],
  files = [file],
  refs = ["base", "base"],
  results = jobs,
} = {}) {
  return assess({
    expected,
    jobs: results,
    github: async (path) => {
      if (path.endsWith("/pulls/123")) return snapshots.shift();
      if (path.endsWith("/git/ref/heads/staging")) return { object: { sha: refs.shift() } };
      assert.ok(path.endsWith("/files?per_page=100"));
      if (files instanceof Error) throw files;
      return files;
    },
  });
}

test("reports an allowlisted small change after the same run's three jobs pass", async () => {
  const result = await evaluate();
  assert.deepEqual(result, { eligible: true, reasons: [], totalEffectiveLOC: 400 });
  assert.match(render(result), /Eligible under dry-run policy.*\n/);
  assert.match(render(result), /No merge or deployment was requested/);
});

test("fails closed for a missing, skipped, failed or cancelled required job", async () => {
  for (const outcome of [undefined, "skipped", "failure", "cancelled"]) {
    const report = await evaluate({ results: { ...jobs, database: outcome } });
    assert.equal(report.eligible, false);
    assert.match(render(report), /Required CI job did not pass: database/);
  }
});

test("blocks sensitive and unknown paths, renames, deletes and binary changes", async () => {
  for (const change of [
    { filename: ".github/workflows/nextjs.yml" },
    { filename: "database/migrations/0014.sql" },
    { filename: "src/lib/access/directory.ts" },
    { filename: "pnpm-lock.yaml" },
    { filename: "vercel.json" },
    { status: "renamed", previous_filename: ".github/policy.mjs" },
    { status: "removed" },
    { patch: undefined },
  ]) {
    assert.match(render(await evaluate({ files: [{ ...file, ...change }] })), /outside the pilot/);
  }
});

test("blocks drafts, forks, wrong targets, closed PRs and unknown mergeability", async () => {
  for (const change of [
    { draft: true },
    { state: "closed" },
    { head: { ...pr.head, repo: { full_name: "fork/repo" } } },
    { base: { ...pr.base, ref: "main" } },
    { mergeable: null },
  ]) {
    assert.equal((await evaluate({ snapshots: [{ ...pr, ...change }, pr] })).eligible, false);
  }
});

test("blocks if Staging or the PR changed before or during assessment", async () => {
  for (const scenario of [
    { refs: ["moved"] },
    { refs: ["base", "moved"] },
    { snapshots: [pr, { ...pr, head: { ...pr.head, sha: "new-head" } }] },
  ]) {
    assert.match(render(await evaluate(scenario)), /moved|changed during evaluation/);
  }
});

test("blocks above the existing PR size soft limit, including fractional effective LOC", async () => {
  assert.match(
    render(await evaluate({ files: [{ ...file, deletions: 1 }] })),
    /Effective LOC exceeds/,
  );
});

test("incomplete file metadata and API failures do not produce a positive or leak errors", async () => {
  for (const files of [[], [{ ...file, additions: undefined }], new Error("must not leak")]) {
    const report = await evaluate({ files });
    assert.equal(report.eligible, false);
    assert.doesNotMatch(render(report), /must not leak/);
  }
});
