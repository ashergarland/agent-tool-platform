# Documentation impact pilot

## PLAT-DOC-IMPACT-001 — Advisory path evidence

**Owner:** Platform maintainers. **Lifecycle:** proposed; owner approval is pending.
**Evidence:** partial; local fixtures and a hosted pilot run passed, with limitations below.
**Base:** main `37bf4eabaea7fd6c64e59246aae8d8d387502c64`. See the merged
[contributor workflow](https://github.com/ashergarland/agent-tool-platform/blob/main/docs/documentation-driven-development.md#contributor-workflow).

The pilot compares the merge base of the supplied base and head commits with the head, using Git
paths, including both sides of renames and deletions. It reports each affected surface, its owner,
and whether a corresponding guide was added or modified. A deleted guide is not an update. Shallow
history and paths that are not valid UTF-8 make the comparison unavailable rather than incomplete.
Matching paths are evidence to review, not proof of correctness, completeness, or a behavior change.
Findings and missing Git history are advisory, not a CI gate. Existing checks remain unchanged.

| Surface and owner area                 | Exact paths or prefixes watched                                                                                                                           | Corresponding guides (any one)           |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Runtime exports — Platform Runtime     | `packages/runtime/package.json`, `packages/runtime/src/index.ts`, `packages/runtime/src/*/index.ts`                                                       | `packages/runtime/README.md`             |
| Deployment schemas — Platform Runtime  | `packages/runtime/schemas/deployment/v1/`, `packages/runtime/src/deployment/schemas.ts`                                                                   | `docs/deployment-contracts.md`           |
| Registry schemas — Platform Registry   | `packages/capability-registry/schemas/v1/`, `packages/capability-registry/src/schema.ts`                                                                  | `packages/capability-registry/README.md` |
| Agent preparation — Platform Agent Kit | `packages/agent-kit/src/preparation.ts`, `packages/agent-kit/src/readiness.ts`, `packages/agent-kit/src/schemas.ts`, `packages/agent-kit/src/instance.ts` | `packages/agent-kit/README.md`           |
| Builder contract — Platform Builder    | `apps/agent-builder/src/shared/contracts.ts`, `apps/agent-builder/src/server/service.ts`                                                                  | `apps/agent-builder/README.md`           |

This deliberately small list is not a complete public API inventory. Unmapped paths are not proof
of no impact. Capability owners retain their domain contracts and tests; no consumer rollout is
included.

### Acceptance examples

- Runtime export changed without its guide → Runtime finding; changing only the root `README.md`
  does not clear it. Changing the Runtime guide too → evidence reported, not semantic approval.
- Deleting or renaming a watched path → report its surface; deleting its guide does not satisfy it.
- Docs-only changes → no mapped surface; unmapped internal code → no mapped surface, with a
  reminder to explain impact. Missing base or merge history → explicitly report unavailable
  evidence, never claim a clean comparison.
- A PR body may include `<!-- documentation-impact: no-impact: explanation -->` for an internal
  change. Show the explanation to reviewers; it never suppresses a mapped finding or replaces
  regression evidence. Empty explanations and examples inside Markdown code fences do not count.
- Paths with spaces, tabs, newlines or shell metacharacters remain data, never shell commands.

### Operation and evidence

Run `node scripts/documentation-impact.mjs BASE HEAD` in a full Git checkout with Node 22 or later.
For example, to supply the same explanation as a PR body locally:

```sh
DOCUMENTATION_IMPACT_BODY='<!-- documentation-impact: no-impact: internal refactor; regression tests pass -->' \
  node scripts/documentation-impact.mjs BASE HEAD
```

The PR workflow uses the event's base and head SHAs, read-only contents permission, full checkout
history and checkout v7.0.1 pinned to `3d3c42e5aac5ba805825da76410c181273ba90b1`. It also runs
when the PR body is edited so a justification can be reviewed. No credentials, external providers,
deployments, publishes, or merges are needed. The workflow runs offline after checkout and writes
only a job summary; no PR write or required status is configured by this pilot.

Checks actually run locally (Node v24.22.1, Git 2.56.1):

- `node --test scripts/documentation-impact.test.mjs` — seven passed. Disposable local Git fixtures
  covered all mapped surfaces, matching and unrelated guides, deletion and renames, docs-only,
  internal-only, genuine and fenced-example justification, missing/shallow history, unusual and
  non-UTF-8 paths, and summary escaping. No live provider or domain capability was used.
- `node --check scripts/documentation-impact.mjs` and
  `node --check scripts/documentation-impact.test.mjs` — passed.
- `node scripts/documentation-impact.mjs 37bf4eabaea7fd6c64e59246aae8d8d387502c64 HEAD` —
  reported unavailable evidence because this checkout is shallow; it made no impact conclusion.
- `npm ci --offline --ignore-scripts --no-audit --no-fund` — unavailable: packages not cached.
- Prettier 3.9.6 — the exact lockfile tarball was downloaded, SHA-512 integrity verified against
  `package-lock.json`, then used to format and check these three new files.
- The [hosted advisory workflow](https://github.com/ashergarland/agent-tool-platform/actions/runs/51969786716)
  passed at `912914f`, before the fenced-example follow-up.

Evidence remains partial: path matching cannot determine semantics, locate every affected
contract, verify consumer pins, or decide lifecycle. Consumer pins were not inspected and no
consumer adoption is claimed. Reviewers must inspect the change and relevant evidence; owner
decisions remain separate from test results. The hosted workflow on this follow-up and the full
existing CI suite remain unverified.
