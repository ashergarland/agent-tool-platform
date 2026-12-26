# Documentation impact pilot

## PLAT-DOC-IMPACT-001 — Advisory path evidence

**Owner:** Platform maintainers. **Lifecycle:** proposed; owner approval is pending.
**Evidence:** missing until the checks below are run. **Base:** main
`37bf4eabaea7fd6c64e59246aae8d8d387502c64`. The
[reviewed pilot standard](https://github.com/ashergarland/agent-tool-platform/blob/2f49714c158fc846895ea4081b7e2891c3c6b5e0/docs/documentation-driven-development.md#contributor-workflow)
is a reference, not a dependency on the open PR #35.

The pilot compares the merge base of the supplied base and head commits with the head, using Git
paths, including both sides of renames and deletions. It reports each affected surface, its owner,
and whether a corresponding guide was added or modified. A deleted guide is not an update.
Matching paths are evidence to review, not proof of correctness, completeness, or a behavior change.
Findings and missing Git history are advisory, not a CI gate. Existing checks remain unchanged.

| Surface and owner area | Exact paths or prefixes watched | Corresponding guides (any one) |
| --- | --- | --- |
| Runtime exports — Platform Runtime | `packages/runtime/package.json`, `packages/runtime/src/index.ts`, `packages/runtime/src/*/index.ts` | `packages/runtime/README.md` |
| Deployment schemas — Platform Runtime | `packages/runtime/schemas/deployment/v1/`, `packages/runtime/src/deployment/schemas.ts` | `docs/deployment-contracts.md` |
| Registry schemas — Platform Registry | `packages/capability-registry/schemas/v1/`, `packages/capability-registry/src/schema.ts` | `packages/capability-registry/README.md` |
| Agent preparation — Platform Agent Kit | `packages/agent-kit/src/preparation.ts`, `packages/agent-kit/src/readiness.ts`, `packages/agent-kit/src/schemas.ts`, `packages/agent-kit/src/instance.ts` | `packages/agent-kit/README.md` |
| Builder contract — Platform Builder | `apps/agent-builder/src/shared/contracts.ts`, `apps/agent-builder/src/server/service.ts` | `apps/agent-builder/README.md` |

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
  regression evidence. Empty explanations do not count.
- Paths with spaces, tabs, newlines or shell metacharacters remain data, never shell commands.

### Operation and evidence

Planned local usage: `node scripts/documentation-impact.mjs BASE HEAD`, optionally supplying the
PR body through `DOCUMENTATION_IMPACT_BODY`. The PR workflow uses the event's base and head SHAs,
read-only contents permission, full checkout history and checkout v7 pinned to
`3d3c42e5aac5ba805825da76410c181273ba90b1`. No credentials, external providers, deployments,
publishes, or merges are needed. The workflow runs offline after checkout and writes only a job
summary; no PR write or required status is configured by this pilot.

Checks run and outcomes: pending implementation.

Gaps: path matching cannot determine semantics, locate every affected contract, verify consumer
pins, or decide lifecycle. Reviewers must inspect the change and relevant evidence; owner decisions
remain separate from test results. Hosted workflow execution is not established by local fixtures.
