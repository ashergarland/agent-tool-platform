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

## PLAT-DOC-IMPACT-002 — Shared consumer checker

**Lifecycle:** proposed; owner approval is pending. **Evidence:** partial; local fixtures only until
the hosted smoke job has run. No consumer repository has adopted this.
**Base:** [#37](https://github.com/ashergarland/agent-tool-platform/pull/37) at
`06f466889b406f6bc30846c404c62baf741c7770`.

The composite action `.github/actions/documentation-impact` runs the same checker as the pilot, from
the action's installed directory, against a repository the caller has already checked out. It reuses
the change detection, guide matching and justification rules above. Nothing is published as a
package. The Platform CLI, table and workflow are unchanged, apart from bounded report text and
additional escaping of `*`, `_` and `~`.

### Ownership

- Platform maintainers own the checker, the action, this contract and its compatibility.
- Each consumer repository owns its mapping, its guides, its caller workflow and the Platform commit
  SHA it pins. Its domain contracts and routing policy stay in that repository.
- A Platform change reaches a consumer only when the consumer reviews and updates its pin.

### Consumer mapping

The mapping is `.github/documentation-impact.json`, read as committed at the head revision. It is a
non-empty JSON array of objects with exactly these fields:

| Field   | Value                                                                                   |
| ------- | --------------------------------------------------------------------------------------- |
| `name`  | Non-empty label for the surface, at most 200 characters.                                |
| `owner` | Non-empty label for its owner, at most 200 characters.                                  |
| `paths` | Non-empty array. Each entry is an exact file path, or a directory prefix ending in `/`. |
| `docs`  | Non-empty array of exact file paths. Changing any one of them is reported as evidence.  |

```json
[
  {
    "name": "Public API",
    "owner": "Example maintainers",
    "paths": ["src/api/", "openapi.json"],
    "docs": ["docs/api.md", "README.md"]
  }
]
```

Paths are relative to the repository root, use `/`, and are compared as literal, case-sensitive
strings. `*`, `?`, `$(...)` and similar have no special meaning, so `src/**` does not watch `src/`.
A leading `/`, a backslash, a control character, an empty, `.` or `..` segment, and a `docs` entry
ending in `/` are rejected. The file must be a regular file of at most 64 KiB, with at most 50
objects and 100 entries in each array.

A missing or invalid mapping is reported as such, with no conclusion about impact. The Platform table
is never used as a fallback. Because the mapping comes from the head revision, a pull request can
change it; the report says when it did, so review that edit with the findings.

### Action inputs and output

| Input             | Default                             |
| ----------------- | ----------------------------------- |
| `repository-path` | `.` (relative to the job workspace) |
| `base`            | The pull request base SHA           |
| `head`            | The pull request head SHA           |
| `body`            | The pull request body               |

The `report` output is the path of a temporary file holding the Markdown report, which is also added
to the job summary.

The action installs nothing and makes no network calls. It needs `bash`, `git` and Node 22 or later
on `PATH`. It never imports or runs files from the caller's repository, asks for no credentials and
writes nothing to the pull request. Findings, a missing or invalid mapping and unavailable history
all leave the step successful; do not make it a required status. A broken runner or action
installation (for example, no `node`), or a pull request body over the runner's limit for one
environment variable (128 KiB on Linux), can still fail the step.

Pull request text, paths and the mapping are untrusted. They are escaped in the report; long values
are cut to 1,000 characters, each list to 50 entries and the whole report to about 100,000
characters, with a notice when something is left out. The report links to this guide in the
Platform repository, at the pinned action SHA when GitHub supplies one and otherwise on `main`. It
never treats a consumer SHA as a Platform commit.

### Caller workflow

Copy this to `.github/workflows/documentation-impact.yml` in the consumer repository. Replace the
placeholder with the full 40-character SHA of a Platform commit you have reviewed; no tag or branch
is recommended. Run it on `pull_request` only, never `pull_request_target`.

```yaml
name: Documentation impact (advisory)

on:
  pull_request:
    types: [opened, synchronize, reopened, edited]

permissions:
  contents: read

jobs:
  documentation-impact:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ github.event.pull_request.head.sha }}
          fetch-depth: 0
          persist-credentials: false
      - uses: ashergarland/agent-tool-platform/.github/actions/documentation-impact@<FULL_40_CHARACTER_PLATFORM_COMMIT_SHA>
```

### Acceptance examples

Using the example mapping above, run from the consumer checkout:

- `src/api/users.ts` changes and only `CHANGELOG.md` is edited → a `Public API` finding. Also editing
  `docs/api.md` → evidence reported, not semantic approval.
- `openapi.json` changes → finding; `openapi.json.bak` or `src/apiary.ts` changes → no mapped
  surface.
- A watched file is renamed or deleted → its old path is reported. Deleting `docs/api.md` does not
  count as updating it.
- The mapping is absent, is not valid JSON, has the wrong shape, holds an unsafe path or is a
  symbolic link → the problem is named and no conclusion is drawn. No Platform surface appears.
- Missing or shallow history → comparison unavailable and no conclusion.
- Filenames, `name`, `owner` and explanations containing Markdown, HTML or shell characters are
  shown as inert text.
- A no-impact explanation is shown but does not remove a finding.

### Operation and evidence

Locally, from a full checkout of the consumer repository:

```sh
node /path/to/agent-tool-platform/scripts/documentation-impact.mjs --consumer BASE HEAD
```

The `consumer-smoke` job in this repository's advisory workflow runs the local action against a
disposable fixture repository. It does not change any existing gate.

Checks actually run locally (Node v24.22.1, Git 2.56.1):

- `node --test scripts/documentation-impact.test.mjs` — 16 passed: the seven pilot tests and nine
  consumer tests run from a directory outside the fixture repository.
- `npm run test:coverage` — 605 passed, 2 skipped (Platform); 72 passed, 1 skipped (Agent Builder).
- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run release:check` and
  `npm run package:smoke` — passed. None publishes.
- `npx prettier --check .` (repository version 3.9.6) — passed.
- The action and smoke job shell steps, executed directly with `bash` against the fixture — the
  expected finding was reported. This does not exercise GitHub's composite action loader.

Not verified: a consumer repository, a remote `uses:` reference at a pinned SHA (including the value
GitHub supplies for `github.action_ref`), Windows runners and Node 22.
