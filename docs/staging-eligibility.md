# Staging eligibility dry run

This is a read-only report in **Actions → Next.js checks → Staging eligibility (dry run)** for a
pull request into `staging`. It runs after `verify`, `database`, and `Pilot browser journey` in
the same run. It never merges, writes PR metadata, changes branch protection, or requests a Vercel
deployment. A green job only means the report ran; open the summary to see **Eligible** or
**Blocked**.

The pilot accepts an open, non-draft, mergeable, same-repository PR; the PR head and Staging base
must still match the run. All three jobs must have succeeded, changes must be within the small
directory-presentation/documentation allowlist, and the complete diff must be at most 30 files and
400 effective lines using the existing PR size calculation. Unknown paths, renames, removals,
binary changes, and missing evidence block eligibility. Keep real resident data out of tests,
screenshots, and reports.

The report executes the checker from the base checkout, not the candidate code. The workflow itself
is still a PR workflow and its definition is not an enforcement boundary. Do not grant it write
permissions or treat its result as authorization. Before enabling any merging, move enforcement to
a separately trusted workflow or app, pin the policy, and separately verify all active GitHub
requirements, including unresolved conversations. No Production promotion belongs in this flow.

## First live checks

1. The bootstrap PR reports that the policy is not yet on Staging; the existing verify job tests the
   candidate implementation without write credentials. Merge the bootstrap PR manually only after
   review.
2. Run a small, genuine directory copy/presentation PR and verify eligibility against current Staging
   after CI. Check a deliberately out-of-scope PR still reports a blocker even if CI is green.
3. Record the two reports before considering automation. A successful report is not a deployed smoke
   test. Verify the deployed commit and relevant flow on the hosted Staging environment separately.
