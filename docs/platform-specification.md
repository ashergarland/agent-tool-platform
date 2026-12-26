# Platform system map and specification

Reviewed against main revision `37bf4eabaea7fd6c64e59246aae8d8d387502c64`. This is a navigational
map and a worked rule, not a replacement for the linked contracts. The
[documentation standard](documentation-driven-development.md) defines status and evidence.

## System and ownership

Builder → Agent Kit → Capability Registry: Builder collects a definition; Agent Kit resolves
profiles and bindings, builds a lock and host outputs, and plans/prepares an environment; Registry
supplies static capability metadata. Capabilities use Runtime; Testkit provides reusable
conformance checks. Neither Agent Kit nor Build executes capability tools. Runtime owns shared
transport and safety primitives, not capability-specific behavior. Capability repositories own
their domain schemas, tests and tool routing; agent repositories own cross-capability routing and
product evaluations.

The standalone [source catalog](https://github.com/ashergarland/agent-tool-server-registry/blob/6fa7d51c1b4186688255905ac7ad3f08c0f377fa/README.md)
is owned by `agent-tool-server-registry` and has its own handwritten
[`catalog.json`](https://github.com/ashergarland/agent-tool-server-registry/blob/6fa7d51c1b4186688255905ac7ad3f08c0f377fa/catalog.json)
for broad source-repository discovery and lifecycle information. Change discovery information
there; capability repositories remain authoritative for their own contracts.

Platform's [Registry source entries](../packages/capability-registry/data/entries) are separate
reviewable metadata for the versioned Builder/Agent Kit Registry, not a live network registry.
Change versioned Builder metadata in those entries under Platform ownership, coordinating with
the capability owner as needed. The generated
[registry data](../packages/capability-registry/data/first-party-registry.json) ships with the
versioned Registry package; its [schemas](../packages/capability-registry/schemas/v1) and
[reader/validation](../packages/capability-registry/src) define the local contract. Source
revisions within entries identify capability provenance, not a consumer's installed version.
Inclusion in either catalog does not imply inclusion in the other.

## Coverage map

Owners are listed per surface; capability and agent contracts remain with their respective
repositories. Tests are representative, not exhaustive.

| Public surface                        | Owner                                                                | Controlling specification / definition                                                                                                                                                                                                                                     | Representative evidence                                                                                                                             | Gap                                                                                                             |
| ------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Runtime API, transports and safety    | Platform                                                             | [Runtime guide](../packages/runtime/README.md), [exports](../packages/runtime/package.json)                                                                                                                                                                                | [HTTP](../tests/http.test.ts), [MCP](../tests/mcp.test.ts), [mutations](../tests/mutations.test.ts)                                                 | No complete rule-by-rule API coverage map yet.                                                                  |
| Testkit conformance                   | Platform; capability owners run domain tests                         | [Testkit guide](../packages/testkit/README.md), [exports](../packages/testkit/package.json)                                                                                                                                                                                | [conformance](../tests/conformance.test.ts)                                                                                                         | Passing shared suites does not establish capability domain safety.                                              |
| Source discovery catalog              | `agent-tool-server-registry`; capability owners own source contracts | [Catalog guide](https://github.com/ashergarland/agent-tool-server-registry/blob/6fa7d51c1b4186688255905ac7ad3f08c0f377fa/README.md), [catalog.json](https://github.com/ashergarland/agent-tool-server-registry/blob/6fa7d51c1b4186688255905ac7ad3f08c0f377fa/catalog.json) | [Catalog validation](https://github.com/ashergarland/agent-tool-server-registry/blob/6fa7d51c1b4186688255905ac7ad3f08c0f377fa/scripts/validate.mjs) | Catalog validation is offline; inclusion does not establish Platform Registry coverage or capability readiness. |
| Capability Registry                   | Platform; capability owners own source contracts                     | [Registry guide](../packages/capability-registry/README.md), [schemas](../packages/capability-registry/schemas/v1), [entries](../packages/capability-registry/data/entries)                                                                                                | [registry tests](../packages/capability-registry/tests/registry.test.ts)                                                                            | Source-checkout verification is optional; entries are not proof of installed consumer pins.                     |
| Agent Kit composition and preparation | Platform                                                             | [Agent Kit guide](../packages/agent-kit/README.md), [schemas](../packages/agent-kit/src/schemas.ts)                                                                                                                                                                        | [Agent Kit tests](../tests/agent-kit.test.ts), [local artifact contract](../tests/local-artifact-contract.test.ts)                                  | Environment and real capability execution require separate evidence.                                            |
| Builder                               | Platform                                                             | [Builder guide](../apps/agent-builder/README.md), [shared contracts](../apps/agent-builder/src/shared/contracts.ts)                                                                                                                                                        | [acceptance](../apps/agent-builder/tests/acceptance.test.ts)                                                                                        | Default Prepare evidence does not establish a runnable instance.                                                |
| Deployment, workflows and release     | Platform; callers own adoption and pins                              | [deployment](deployment-contracts.md), [deployment schemas](../packages/runtime/schemas/deployment/v1), [capability workflows](capability-workflows.md), [release](releasing.md)                                                                                           | [deployment](../tests/deployment.test.ts), [workflow](../tests/capability-workflows.test.ts), [release](../tests/release.test.ts)                   | Live deployments, publication and consumer adoption are not proven by local tests.                              |

## PLAT-VISION-001 — Developer Optimization Vision selection

**Owner:** Platform for composition and Registry metadata; Vision's owner for domain behavior.
**Lifecycle:** unassigned observed behavior, with partial evidence; owner approval of this rule is
not established, and it is not a new product decision.
**Revision:** the reviewed main revision above, not a claim about a released package or consumer
pin. The [preset](../apps/agent-builder/src/shared/developer-optimization-preset.ts) explicitly
selects `vision` profile `local-package`.

**Behavior, scope and prerequisites:** The [Vision source entry](../packages/capability-registry/data/entries/vision.json)
maps `local-package` to `local-stdio`, a local stdio npm binding. Its dimensions are local,
package, local-process, filesystem, no provider, and **mutating**. It declares filesystem read,
process execution and artifact write permissions, `artifact-create` effects, and requires allowed
image roots and a local Python worker. It requires no provider or secret for this profile.
[Resolution](../packages/agent-kit/src/resolution.ts) selects the explicit profile and records its
binding and requirements in the build. The current entry's npm artifact is `declared` at
`0.0.0-development`, not evidence of publication. Registry metadata describes intent and
prerequisites; it does not install or run Vision.

**Side effects:** Build resolves a portable lock and host outputs; it does not execute tools.
Prepare plans and reconciles environment evidence without changing the selected lock, version,
profile or binding. With a suitable driver it can materialize or verify a local artifact; host
integration must consume the verified realization. Run is a separate concern, and actual Vision
artifact creation belongs to the capability. See [Agent Kit stages](../packages/agent-kit/README.md#build-prepare-agent-instance-and-run)
and [local artifact driver](../packages/agent-kit/src/local-artifacts.ts).

**Failures and recovery:** Missing evidence is setup needed, not proof of a failed installation.
Builder's [default environment](../apps/agent-builder/src/server/service.ts) has an empty
readiness snapshot, host integration `setup-required` and no preparation driver. Its actions
therefore need setup; the acceptance case does not exercise the npm driver. Supply required setup
and verified environment evidence in a suitable environment, then re-prepare the same locked
build; a changed lock digest is rejected.

If an npm driver is explicitly supplied, it requires materializable artifact metadata: otherwise it
returns `setup-required` / `artifact-not-materializable`. The current Vision entry has no
`localExecution` materialization metadata, so its declared artifact alone is insufficient for that
driver. An absent installation returns `setup-required` / `artifact-not-materialized`; integrity
mismatch, corruption, input, limit or materialization failures return `unavailable`. An
unavailable binding makes the instance `UNAVAILABLE`, rather than `READY`; remaining setup needs
produce `NEEDS_SETUP` when nothing is unavailable. Investigate and restore the exact trusted
artifact/evidence before retrying; do not substitute a different lock. See the
[driver](../packages/agent-kit/src/local-artifacts.ts) and
[instance state derivation](../packages/agent-kit/src/preparation.ts).

**Acceptance examples and evidence:**

1. Given the preset and current Registry, Build selects Vision `local-package` (mutating, local)
   and deterministically produces a lock and VS Code files. See
   [Builder acceptance](../apps/agent-builder/tests/acceptance.test.ts) and
   [resolution](../packages/agent-kit/src/resolution.ts).
2. Given the default no-evidence environment, Prepare retains the Build's lock digest, schedules
   `make-local-artifact-available` for Vision, reports its readiness as
   `local-setup-required`, host integration as `setup-required`, and the instance as `NEEDS_SETUP`
   with `runnable: false`. The same acceptance test asserts these values and checks that the
   action is present, not that it is the only action. Azure also has `missing-configuration` and
   other setup actions in this preset.
   [Readiness](../packages/agent-kit/src/readiness.ts) defines the state names;
   [preparation](../packages/agent-kit/src/preparation.ts) derives instance state.
3. For an eligible artifact, verified realization is required rather than a status-only claim;
   [local artifact tests](../tests/local-artifact-contract.test.ts) cover missing evidence,
   integrity failure and realization handling using fixtures. They do not prove this Vision
   artifact is installed or runnable.

**Limits and authorization boundary:** Successful Build proves composition and generated outputs,
not installation, usable image roots, Python dependencies, host readiness, running processes, or
successful image analysis. The preset's instructions say to default to read-only and require an
explicit user request, an authorizing profile, satisfied prerequisites and confirmation of the
intended effect before mutation. Selecting the mutating Vision profile makes permissions available;
it is not itself authorization to invoke a mutation. The acceptance test does not demonstrate
actual execution or enforcement of these authorization conditions. Registry and release guides
contain some historical bootstrap/status text; consult the actual release and the consumer's exact
pins rather than assuming current main describes them. No live consumer, provider, or deployment
was verified for this example.
