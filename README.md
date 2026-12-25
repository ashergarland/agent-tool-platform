# agent-tool-platform

Shared runtime, capability registry, testkit, agent composition, and infrastructure primitives for
the Hosted Agent Tool Servers project.

This repository is **not** a tool server, a concrete agent, or a persona. It contains no domain
behaviour: no ASTs, no repositories, no Azure resources, no documents, no images. It owns shared
capability mechanics and the host-neutral composition layer so capabilities and agents can reuse
contracts without duplicating runtimes or host-specific state.

> **Status: v0 foundation.** Runtime, Capability Registry, Agent Kit, and Testkit 0.3.0 are publicly
> available from npm. No infrastructure has been deployed. Future four-package versions are
> published only from intentional release tags; see [`docs/releasing.md`](docs/releasing.md).

Start with the [Platform system map and specification](docs/platform-specification.md) for surface
ownership, contracts, evidence and gaps. Contributors can use the advisory
[documentation-driven development standard](docs/documentation-driven-development.md).

---

## The three layers

```
Agent client
   |
   v
agent-tool-platform runtime
   |
   +-- registry / routing / schemas
   +-- MCP / HTTP / OpenAPI
   +-- auth / errors / lifecycle
   +-- telemetry / safety primitives
   |
   v
Thin capability
   |
   +-- tools
   +-- services
   +-- domain policy
   +-- provider/local engine
```

```mermaid
flowchart TD
    Agent["Agent composition repo<br/>(agent-*)<br/>cross-capability workflow routing"]
    Platform["agent-tool-platform<br/>runtime + testkit + shared infra"]
    Cap1["agent-tool-server-ast-summarizer"]
    Cap2["agent-tool-server-git-optimizer"]
    Cap3["agent-tool-server-…"]

    Agent -->|selects capabilities| Cap1
    Agent --> Cap2
    Agent --> Cap3
    Cap1 -->|depends on| Platform
    Cap2 --> Platform
    Cap3 --> Platform

    subgraph Runtime["What the platform owns"]
      direction LR
      R1["registry · routing · schemas"]
      R2["MCP · HTTP · OpenAPI"]
      R3["auth · errors · lifecycle"]
      R4["telemetry · safety primitives"]
    end

    Platform --- Runtime
```

| Layer      | Repositories          | Owns                                                                                                           |
| ---------- | --------------------- | -------------------------------------------------------------------------------------------------------------- |
| Platform   | `agent-tool-platform` | Transports, contracts, safety primitives, conformance suites, composition mechanics, shared Bicep.             |
| Capability | `agent-tool-server-*` | Domain tools, services, schemas, routing content, safety policy, provider integrations, domain infrastructure. |
| Agent      | Product repositories  | Canonical definitions, capability selection, cross-capability policy, and product-specific evaluation.         |

Two rules follow from this and are worth stating plainly:

- **Tool-level routing belongs to capabilities.** A capability declares when its own tools apply.
- **Cross-capability workflow routing belongs to agent repositories.** The platform never learns
  that "run the Git tool before the AST tool".

Execution location is not an architectural boundary. A capability that runs locally over stdio, in
a container behind HTTP, or as a managed subprocess uses the same runtime and publishes the same
contracts. There is no central proxy and no combined server.

---

## Packages

| Package                                                                    | Purpose                                                                                       |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [`@agent-tool-platform/runtime`](packages/runtime)                         | The shared implementation a capability consumes at runtime.                                   |
| [`@agent-tool-platform/testkit`](packages/testkit)                         | Reusable conformance suites that prove a capability satisfies the platform contracts.         |
| [`@agent-tool-platform/capability-registry`](packages/capability-registry) | Versioned first-party capability metadata, validation, and lookup APIs.                       |
| [`@agent-tool-platform/agent-kit`](packages/agent-kit)                     | Host-neutral agent builds, preparation, Agent Instance records, readiness, and host adapters. |
| [`examples/minimal-capability`](examples/minimal-capability)               | A private fixture used only to prove the platform. Never published, never a product.          |

The package count is small on purpose. Auth, routing, telemetry, errors, and process handling are
modules inside `runtime`, not separate packages: splitting them would buy version skew and nothing
else.

## Applications

[`apps/agent-builder`](apps/agent-builder) is the official local Agent Builder product surface. It
reads the first-party Capability Registry and sends canonical definitions through Agent Kit to
produce deterministic locks, readiness plans, execution bindings, and VS Code files. Its
Automatic, Local only, and Custom capability profile UX keeps the local agent runtime separate from
local, remote, or hybrid capability execution and shows read-only versus mutating posture. It does
not duplicate Registry records, default resolution rules, readiness logic, or host generation.

```text
Browser
   |
   v
Agent Builder loopback application
   |
   +-- @agent-tool-platform/capability-registry
   +-- @agent-tool-platform/agent-kit
   |
   v
AgentDefinition / agent.lock / readiness / VS Code outputs
```

Run it from the repository root:

```bash
npm install
npm run builder:dev
```

The server listens on `127.0.0.1:4173` by default. Builder implements Define and Build. Prepare and
Run remain visibly separate and are not claimed as complete; see the
[Agent Builder documentation](apps/agent-builder/README.md) for architecture, security boundaries,
and the future Prepare integration seam.

`testkit` and `agent-kit` may depend on `runtime`; `runtime` must not depend on either package. The
registry is a standalone sibling package whose execution-dimension vocabulary is regression-checked
against the runtime deployment contract. Agent Kit consumes the registry through its public reader;
`capability-registry` must never depend on Agent Kit.

### Installation

All four packages are public and scoped to `@agent-tool-platform` on the primary npm registry.
Capability Registry and Agent Kit keep `private: true` in checked-in development manifests until
the release stamper removes that guard in an ephemeral candidate.

```bash
# production capability dependency
npm install @agent-tool-platform/runtime

# capability development and tests
npm install -D @agent-tool-platform/testkit

# composition tooling
npm install @agent-tool-platform/capability-registry
npm install @agent-tool-platform/agent-kit
```

For v0 all four packages are released in lockstep. Testkit depends exactly on Runtime, and Agent Kit
depends exactly on Runtime and Capability Registry at its own version:

| Release state           | Runtime | Registry | Agent Kit | Testkit |
| ----------------------- | ------- | -------- | --------- | ------- |
| Current public baseline | 0.3.0   | 0.3.0    | 0.3.0     | 0.3.0   |
| Future release          | X.Y.Z   | X.Y.Z    | X.Y.Z     | X.Y.Z   |

Installing mismatched Platform versions is unsupported. npm may install duplicate Runtime or
Registry copies, and the packages would no longer share one compatibility contract.

Release verification deliberately distinguishes exact npm tarball SRI from a platform-neutral
digest of package paths and bytes. Publication and recovery require exact artefact identity in the
canonical Linux release environment; cross-platform diagnostics use package content identity
without weakening that release gate. See [Releasing](docs/releasing.md) for the algorithm and usage.

The future `agent-composition-template` consumer must pin Registry and Agent Kit to a real published
Platform version. It must not use `file:` dependencies, copied Platform source, or a sibling
checkout.

`examples/minimal-capability` and this repository's root package stay private and are never
published.

### Agent lifecycle boundary

Agent Kit keeps four product stages distinct:

1. **Build** resolves the immutable agent composition, lock, execution bindings, host
   compatibility, generated host files, and readiness requirements.
2. **Prepare** realizes that exact locked build against named environment evidence and bounded
   consumer-provided preparation actions.
3. **Agent Instance** records a stable build/host/environment identity plus mutable prepared
   readiness.
4. **Run** supplies runtime activity and telemetry outside H7 preparation.

Prepare never selects a different capability version, profile, binding, or adapter when the locked
composition cannot be realized. It reports `NEEDS_SETUP` or, with concrete evidence,
`UNAVAILABLE`. `READY` does not mean `ACTIVE`: an inactive prepared local process can remain ready.
A reachable remote service also does not prove an external provider prerequisite is ready; those
facts are assessed independently.

Prepared Agent Instances use strict, deterministic, consumer-owned serialization. No platform
database, daemon, home-directory store, fleet manager, endpoint value, credential, or local
absolute path is introduced. See the [Agent Kit Prepare documentation](packages/agent-kit) for the
generic API and example.

---

## How a thin capability consumes the runtime

```ts
import { defineAgentToolCapability } from '@agent-tool-platform/runtime';

export default defineAgentToolCapability({
  manifest,
  instructions,

  config: {
    schema: capabilityEnvSchema,
    build({ base, env }) {
      return { ...base, domain: { root: env.CAPABILITY_ROOT } };
    },
    validate(config) {
      // optional cross-field domain validation
    },
  },

  tools,

  createServices(context) {
    return services;
  },

  lifecycle: {
    async start(context) {},
    async stop(context) {},
  },

  readiness: [async (context) => ({ name: 'domain', state: 'ready' })],

  protectedRoutes: [],

  telemetry: {
    estimateInvocation(context) {
      return {};
    },
  },
});
```

An entry point is then three lines:

```ts
import { startAgentToolApplication } from '@agent-tool-platform/runtime';
import capability from './capability.js';

await startAgentToolApplication(capability);
```

`createAgentToolApplication(capability)` returns the assembled application without binding a
listener, which is what tests use.

### Local stdio entry points

A capability launched by an agent host over stdio uses the stdio helper instead. It is the
preferred startup mechanism for a local entry point, and it owns the same mechanics every stdio
capability would otherwise rewrite: a silent logger, local execution semantics, the application,
the capability lifecycle, the MCP server, the transport, signal handling, ordered teardown, and a
truthful exit code.

```ts
import { startStdioAgentToolApplication } from '@agent-tool-platform/runtime';
import capability from './capability.js';

await startStdioAgentToolApplication(capability, {
  // The capability's own environment policy — the platform never learns what this variable means.
  env: {
    ...process.env,
    CAPABILITY_WORKSPACE_ROOT: process.env.CAPABILITY_WORKSPACE_ROOT?.trim() || process.cwd(),
  },
});
```

It returns `{ application, server, transport, close }`, so a test or an advanced caller can reach
the same application object `createAgentToolApplication` would have produced, and tear it down
without reimplementing the order.

**No HTTP listener is bound**, and nothing but protocol traffic reaches stdout. stdio is a local
pipe owned by the process that launched it, so the platform applies local execution semantics over
whatever environment it is handed: authentication is disabled because the stdio principal is fixed
and anonymous, `NODE_ENV` is `development` unless the caller is testing, and the host is loopback.
Those values are applied **after** the caller's environment, so an inherited production environment
cannot decide how a local pipe runs — and cannot turn one into an unauthenticated hosted service,
because no listener exists to reach. Hosted HTTP is unaffected: disabled authentication is still
refused in production there.

Capability-specific variables pass through untouched. The platform does not know what
`AST_WORKSPACE_ROOT`, `DATA_ROOT`, or `DOCS_PATH` mean, and it must not learn.

### Who owns what

| The runtime owns                        | The capability owns             |
| --------------------------------------- | ------------------------------- |
| Application lifecycle                   | Domain configuration extension  |
| Logger construction and redaction       | Domain services                 |
| Base configuration                      | Domain tools                    |
| Authentication                          | Domain routing content          |
| Registry construction                   | Domain safety policy            |
| HTTP server                             | Domain readiness                |
| MCP servers (stdio and Streamable HTTP) | Genuine domain extension routes |
| HTTP and stdio startup and shutdown     | Domain environment defaults     |
| OpenAPI generation                      | Domain telemetry estimates      |
| Readiness aggregation                   |                                 |
| Request identity                        |                                 |
| Rate limiting                           |                                 |
| Cancellation propagation                |                                 |
| Baseline invocation telemetry           |                                 |
| Normalized errors                       |                                 |

There is deliberately **no** universal `Services` interface and **no** single `AppConfig` union.
The capability definition is generic over both, so `AstServices` and `AzureServices` never have to
know each other exist.

---

## Tools and routing

```ts
export const getFileSkeleton = defineTool({
  name: 'get_file_skeleton',
  title: 'Get file skeleton',
  summary: 'Return a declaration-only view of one file.',
  description: 'Return exported declarations, signatures, and bounded documentation.',
  kind: 'read',
  routing: {
    useWhen: ['you need a file API before reading its implementation'],
    doNotUseWhen: ['you need runtime behaviour; every body is removed'],
    prerequisites: [],
    nextSteps: ['get_dependency_graph'],
    scope: 'one workspace root',
    changesState: false,
  },
  inputSchema,
  outputSchema,
  async handler(input, services, context) { … },
});
```

The registry is the single source of truth. It:

- rejects duplicate and malformed tool names,
- validates every input **and** every output through Zod,
- generates input and output JSON Schema,
- normalizes handler failures through the shared error model,
- never returns invalid handler output to a caller, and never names the offending value,
- retains both the declared description and the rendered agent-facing description,
- exposes routing metadata and resolved annotations through `list()`, `get()`, `has()`, `invoke()`.

Because every transport reads from that one registry, this invariant holds by construction and is
enforced by a test:

```
registry tool count == HTTP endpoint count == OpenAPI operation count == MCP tool count
```

Annotations default from `kind` (`read` → read-only and idempotent; `write` → destructive) and a
tool may override any of them. `scope` is optional free text; the platform has no opinion about
what a scope _is_, which is why nothing Azure-specific survived generalization.

The rendered state line states only what the platform knows: whether the tool changes state. It
does **not** claim a preview exists, because a preview only exists when a tool's own schema offers
one. A gated tool declares that in its own description and routing content — see the fixture's
`put_note`, whose contract genuinely has `dryRun` and `confirm`.

---

## Errors

One bounded, transport-safe model with twelve codes:

`bad_request` · `unauthorized` · `forbidden` · `not_found` · `conflict` · `limit_exceeded` ·
`rate_limited` · `not_ready` · `busy` · `timeout` · `upstream_error` · `internal_error`

- Messages and details are bounded in both breadth and width.
- Detail bounding is **recursive**: nested entries, array lengths, string lengths, and nesting depth
  are all capped, with a total node budget across the whole structure, so no shape produces an
  unbounded HTTP or MCP payload. Circular references become `[circular]` rather than being
  followed. Small structured details survive untouched.
- HTTP status and retryability are mapped centrally.
- `toPayload(requestId)` never carries a stack, a cause, or an absolute path.
- An unmapped exception becomes a generic `internal_error`; its text is kept server-side as `cause`
  and never sent, because arbitrary exception text is where connection strings and file paths live.

---

## Configuration

`PlatformConfig` owns environment normalization, service metadata, HTTP settings, auth mode, log
level, and the generic mutation policy. A capability extends it:

```ts
export const capabilityConfig = defineCapabilityConfig({
  schema: capabilityEnvSchema,
  build: ({ base, env }) => ({ ...base, domain: { … } }),
  validate: (config) => { /* cross-field invariants */ },
});
```

Blank variables behave as unset, booleans are strict rather than truthy, and `AUTH_MODE=disabled`
is refused in production.

### Platform environment variables

Everything below is read by the runtime itself. A capability adds its own variables through its
schema and never has to redeclare these.

| Variable                                  | Default             | Purpose                                                                   |
| ----------------------------------------- | ------------------- | ------------------------------------------------------------------------- |
| `NODE_ENV`                                | `development`       | `development`, `test`, or `production`. Production forbids disabled auth. |
| `HOST` / `PORT`                           | `0.0.0.0` / `8080`  | Listener address.                                                         |
| `LOG_LEVEL`                               | `info`              | Pino level.                                                               |
| `SERVICE_NAME` / `SERVICE_VERSION`        | capability manifest | Overrides the capability's declared identity.                             |
| `GIT_SHA`                                 | `unknown`           | Reported by `/version`.                                                   |
| `PUBLIC_BASE_URL`                         | —                   | Advertised as the OpenAPI server URL.                                     |
| `BODY_LIMIT_BYTES`                        | `1000000`           | Maximum request body.                                                     |
| `TRUST_PROXY`                             | `false`             | `false` or a CSV of trusted immediate proxy IPv4/IPv6 addresses or CIDRs. |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_MS` | `120` / `60000`     | Per-principal fair-use budget. `0` disables.                              |
| `PRE_AUTH_RATE_LIMIT_MAX`                 | `30`                | Pre-auth abuse budget, keyed by address.                                  |
| `REQUEST_TIMEOUT_MS`                      | `0`                 | Per-request deadline. `0` disables.                                       |
| `SHUTDOWN_GRACE_MS`                       | `10000`             | Grace period before a signal-driven shutdown gives up.                    |
| `AUTH_MODE`                               | `api-key`           | `api-key`, `entra-jwt`, or `disabled`.                                    |
| `API_KEYS`                                | —                   | CSV. Each key must be a high-entropy random token.                        |
| `ENTRA_TENANT_ID` / `ENTRA_AUDIENCE`      | —                   | Required for `entra-jwt`.                                                 |
| `ENTRA_ALLOWED_APP_IDS`                   | —                   | Optional CSV allow-list of calling applications.                          |
| `ENTRA_CLOCK_TOLERANCE_SECONDS`           | `60`                | Skew tolerance for token validation.                                      |
| `ENTRA_JWKS_URI`                          | tenant discovery    | Override for the key set endpoint.                                        |
| `MUTATIONS_ENABLED`                       | `false`             | Whether state-changing tools may execute at all.                          |
| `MUTATION_CONFIRMATION_REQUIRED`          | `true`              | Whether execution requires explicit confirmation.                         |

---

## Authentication

One contract, three modes:

| Mode        | Behaviour                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `api-key`   | Fixed-width keyed HMAC comparison, minimum-entropy enforcement at configuration time, safe fingerprint as the principal id. No length oracle, no raw credential in logs. |
| `entra-jwt` | Remote JWKS, both Entra issuer forms, exact audience match, clock tolerance, optional calling-application allow-list.                                                    |
| `disabled`  | Anonymous principal. Allowed locally, refused in production.                                                                                                             |

`Authenticator` does not depend on Fastify. The HTTP layer adapts a Fastify request into a small
transport-neutral `AuthenticationRequest`, so a future transport, or a test, can authenticate
without an HTTP framework.

---

## HTTP surface

| Public              | Protected                    |
| ------------------- | ---------------------------- |
| `GET /health`       | `GET /tools`                 |
| `GET /ready`        | `POST /tools/:toolName`      |
| `GET /version`      | `GET`, `POST`, `DELETE /mcp` |
| `GET /openapi.json` | capability extension routes  |

Installed centrally, once: request identity, `cache-control: no-store`, body ceiling, proxy trust,
error normalization, authentication, two rate-limit budgets, retry-after, invocation logging,
cancellation on disconnect, and lifecycle awareness.

### Two rate-limit budgets

Authenticated traffic is charged to a **per-principal** fair-use budget. Traffic that cannot
authenticate is charged to a separate **pre-auth abuse** budget keyed by address. Keeping them
apart is what stops one unauthenticated caller from consuming another principal's quota.

Rate-limit state is **in-process** for v0. Two replicas each admit the configured maximum; this is
a fair-use and abuse control, not a distributed quota.

With `TRUST_PROXY=false`, forwarded addresses are ignored and the pre-auth budget uses the socket
peer. Behind ingress, callers sharing that peer also share its budget. For per-client accounting,
configure only the immediate ingress peers that can vouch for the nearest `X-Forwarded-For` entry.
Runtime checks the connecting IP against the allowlist and never trusts earlier entries. Positive
hop counts such as `1` and unrestricted `true` fail configuration. Both `TRUST_PROXY` and
programmatic `http.trustProxy` accept individual IP addresses and CIDRs with IPv4 prefixes `/24`
through `/32` or IPv6 prefixes `/64` through `/128`. A broader CIDR or any invalid entry rejects
the whole configuration. These limits do not establish that a range belongs exclusively to your
ingress. Use verified peers or explicitly choose `false`. See
[hosted proxy-trust migration](infra/README.md#hosted-proxy-trust) for deployment guidance.

### Protected extension routes

A capability receives an **already-protected** router — authentication, rate limiting, request
identity, and error handling are installed before it sees the scope:

```ts
protectedRoutes: [
  (router, { services, config, logger }) => {
    router.get('/assets/:id', async (request) => services.assets.head(request.params.id));
  },
],
```

This exists for genuine cases such as streaming asset endpoints or safe aggregate metrics. Public
extension routes are a separate, explicit mechanism, so exposing something unauthenticated is
always a deliberate act.

Both kinds inherit the shutdown admission guard: once the application begins draining, a new
request to either is refused with `not_ready` before the capability handler runs. "Public" means
unauthenticated, not exempt from lifecycle.

---

## MCP

Both stdio and stateless Streamable HTTP are served from the **same registry and the same services**
as HTTP. Server-wide `instructions` are published through initialization. Each tool publishes its
name, title, rendered description, input schema, output schema, and annotations verbatim from the
registry, so an MCP client and an OpenAPI client cannot see different contracts.

Streamable HTTP stays stateless: no session id is issued, none is required, and there is no session
database. Transports and servers are closed on every path, including failure, so nothing leaks.

`ToolInvocationContext.transport` is always accurate: `http`, `mcp-stdio`, or `mcp-http`.

A local stdio process is started with `startStdioAgentToolApplication(capability, options)`, which
connects the platform stdio transport to the same registry and services and never binds a listener.
See [Local stdio entry points](#local-stdio-entry-points).

---

## OpenAPI

OpenAPI 3.1, derived from the registry rather than maintained beside it. One POST operation per
tool, `operationId` equal to the tool name, request and response schemas taken from the registry,
annotations and routing surfaced as extensions, shared platform error responses, and a security
scheme derived from the configured auth mode. Write tools are marked
`x-openai-isConsequential: true`; read tools are not.

---

## Lifecycle, readiness, and cancellation

Application states: `starting → ready → draining → stopped`. This is the _application_ state
machine. A capability's own domain state machine — Doc RAG's index manager, for example — stays
the capability's and is merely connected through `start` and `stop` hooks.

Readiness contributors return `{ name, state: 'ready' | 'degraded' | 'not_ready', detail? }` and the
platform aggregates them for `/ready`. `degraded` stays in rotation, because removing a working
replica over a warning is its own outage. Results are cached and concurrent probes share one
evaluation, so a public probe cannot amplify into expensive work. Detail strings are bounded and a
contributor that throws collapses into an opaque failure, because `/ready` is public.

Cancellation composes application shutdown, HTTP disconnect, and any configured request deadline
into a single signal. `ToolInvocationContext.signal` is never optional.

### Shutdown ordering

`shutdown()` is memoised, so concurrent and repeated calls run teardown exactly once. It proceeds
in a deliberate order:

1. **Begin draining.** The application signal aborts so every in-flight call observes cancellation,
   and an **admission guard** starts refusing new capability work with `not_ready` (503). The guard
   is platform-owned and covers the whole protected scope plus every public capability route
   scope — a capability cannot forget it or opt out.
2. **Wait for in-flight work**, bounded by `SHUTDOWN_GRACE_MS`. The runtime tracks admitted
   invocations _and_ in-flight HTTP requests, so this waits for actual work rather than for a fixed
   delay. A handler that ignores its cancellation signal cannot hold the process open: the wait
   times out, logs a warning, and proceeds.
3. **Run the capability `stop` hook.** This follows the bounded drain. Cooperative work has exited;
   a handler that exceeded the grace period remains a capability defect and cannot keep ordinary
   shutdown open.
4. **Clean lifecycle-owned scratch workspaces.** Cleanup runs after the stop hook only when admitted
   tools and custom routes are actually idle. If the bounded drain timed out, scratch cleanup is
   deferred until the tracked work exits rather than deleting a directory underneath it.
5. **Close the listener and remaining connections.** Fastify stops accepting new TCP connections
   and destroys persistent network sockets that are still active after the bounded drain. A forced
   socket close does not count as handler settlement: the handler's promise remains tracked until
   it exits, so deferred scratch cleanup cannot run underneath disconnected code.

A fully drained shutdown resolves only after scratch cleanup. A bounded shutdown with admitted work
still active closes the listener and its active sockets, then rejects as incomplete after scheduling
best-effort cleanup; if an in-process caller keeps the process alive, cleanup runs when that work
later settles. Signal-driven shutdown maps that rejection to a non-zero exit instead of terminating
with a false clean result. It never extends the drain indefinitely and never deletes the workspace
underneath the active handler.

Steps 1 and 3 together are the point. Waiting alone is not enough: request tracking only protects
work that is _already_ in flight, so without the admission guard a request arriving after the
tracker reaches zero would begin against services that teardown is about to destroy. Admission has
to be closed at the door, because arrival is unbounded in time.

The core operational endpoints — `/health`, `/ready`, `/version`, `/openapi.json` — stay available
throughout, so an orchestrator can still observe a draining replica. `/ready` reports `503` with a
`draining` check while teardown runs.

When `startAgentToolApplication` installs signal handlers, a fully drained and cleaned shutdown
exits `0`; a failed, timed-out, or cleanup-deferred shutdown exits non-zero, so an orchestrator can
tell the difference.
`startStdioAgentToolApplication` uses the same handler — one signal sequence, one set of exit-code
semantics — and differs only in what teardown means: it drains the application, runs the capability
`stop` hook, and closes the MCP server last, exactly where HTTP closes its listener.

Only the first signal starts teardown, and teardown itself is memoised, so a `SIGTERM` chasing a
`SIGINT` cannot run the capability `stop` hook twice. Later signals are **swallowed** rather than
ignored: the handlers stay installed until teardown settles, because a detached handler returns the
next signal to Node's default action, which kills the process part-way through its own teardown and
reports the signal instead of whether the capability actually stopped. Holding the signal is not
open-ended — the backstop timer always ends the process, and it is deliberately referenced so a
stuck teardown cannot exit `0` through an emptied event loop.

---

## Safety primitives

**Concurrency** — `BoundedSemaphore` and `BoundedQueue`. Both are kept: a CPU-bound capability
wants small concurrency with fast rejection, a subprocess capability wants explicit admission with a
visible backlog. Saturation is a retryable `busy`, never unbounded memory. A caller that
disconnects while queued releases its slot immediately.

**Root boundary** — canonicalize, then check containment, then operate on the canonical path.
Symlinks are resolved _before_ containment is checked, so a link whose target escapes is rejected
rather than followed. No capability policy lives here: supported extensions, repository semantics,
allowed source kinds, and image rules are all composed on top by the capability.

For large files, `RootBoundary.openFile` accepts the original untrusted relative input and returns
only descriptor metadata, a bounded positional preview, a descriptor-backed stream, and idempotent
close. POSIX uses `O_NOFOLLOW` for the final component. Windows has no Node-exposed equivalent, so
the runtime documents and tests its weaker post-open `lstat` plus descriptor/path identity strategy
instead of claiming POSIX atomicity. A filesystem that cannot provide non-zero identity metadata is
rejected closed. This confines that one opened file; it does not sandbox later filesystem access by
a subprocess.

**Scratch workspace** — `CapabilityContext.createScratchWorkspace` atomically creates and tracks a
private temporary directory. The runtime removes owned workspaces on startup rollback and after
normal drained shutdown; successful manual disposal releases ownership. POSIX mode is `0700`.
Windows uses its portable directory/lifecycle guarantee because Node mode bits are not Windows ACLs.
Untracked background processes remain capability defects: the runtime cannot know they still use a
directory.

**Safe process execution** — `buildChildEnvironment`, `resolveExecutable`, `runBoundedProcess`.
The child environment is an **allowlist built from scratch**, not a filtered copy, so application
secrets cannot reach a child; there is a regression test proving it. No shell, ever. Timeouts,
cancellation, bounded stdout and stderr, and deterministic cleanup are the platform's; which
executables and which argv are permitted is the capability's.

> This is a library primitive for trusted capability code. It is **not** exposed as a tool and must
> never become a generic remote command-execution interface.

**Mutation gate** — only the generic behaviour: a preview is always allowed, execution requires
mutations to be enabled, and confirmation is enforced when required. Azure subscription
allow-lists, ARM identifiers, deployment scope validation, and Bicep scope rules stay in the Azure
capability.

---

## Telemetry

Intentionally minimal. There is a contract and a no-op default sink, and nothing else: no
Application Insights wiring, no Log Analytics, no workbook, no rollup, no dashboards.

**Telemetry is opt-in.** `createAgentToolApplication` defaults to `noopTelemetrySink`, so a
deployment that has not chosen a sink pays nothing per invocation. To emit invocation telemetry as
structured logs, pass the sink explicitly:

```ts
import { createAgentToolApplication, loggingTelemetrySink } from '@agent-tool-platform/runtime';

const application = await createAgentToolApplication(capability, {
  telemetry: loggingTelemetrySink(logger),
});
```

The runtime records, without any capability cooperation: capability, capability version, tool,
transport, outcome, error code, and duration. A capability may add an `InvocationMeasurement`
(`sourceBytes`, `outputBytes`, `rawEquivalentTokens`, `resultTokens`, `estimatedTokensAvoided`,
`truncated`, `fallback`) through `telemetry.estimateInvocation`.

Nothing else is recorded, and the contract makes it awkward to try: no prompts, source, arguments,
results, file paths, filenames, resource identifiers, or credentials. Measurements are sanitized to
known numeric and boolean fields before they reach a sink, and a sink or estimator that throws can
never fail a tool call.

The single goal for v0 is to establish the contract the eventual "estimated context avoided"
counter needs.

---

## Testkit

```ts
import { runRegistryConformance, runHttpConformance } from '@agent-tool-platform/testkit';

it('satisfies platform registry conformance', async () => {
  await runRegistryConformance({ registry, services });
});
```

Available suites: `runRegistryConformance`, `runRoutingConformance`, `runHttpConformance`,
`runMcpConformance`, `runOpenApiConformance`, `runTransportParity`, `runAuthConformance`,
`runConfigConformance`, `runLifecycleConformance`, `runRootBoundaryConformance`,
`runScratchWorkspaceConformance`, `runProcessConformance`, `runMetadataConformance`,
`runDeploymentContractConformance`.

The testkit imports no test runner, so each suite runs inside whichever `it(...)` a capability
already uses. Every suite tests **platform** invariants only; domain behaviour stays in the
capability's own tests.

Metadata validation is also available as a binary for capability repositories:

```bash
npx agent-tool-validate-metadata --server server.json --package package.json
```

---

## Deployment contracts

Contract v1 links an account-neutral public `capability-profiles.json` declaration to a private,
non-secret desired `deployment-instance`. The shared offline validator enforces immutable
declaration/source/artifact pins, all six profile dimensions, conditional provider/workload/mutation
requirements, rollback intent, capability-owned extension references, and separation from observed
evidence:

```bash
node packages/runtime/bin/validate-deployment.js \
  --declaration capability-profiles.json \
  --instance deployment-instance.json
```

See [`docs/deployment-contracts.md`](docs/deployment-contracts.md) for the document ownership,
canonical discovery rule, JSON Schema and runtime exports, source-checkout flow, and testkit usage.

---

## Shared infrastructure

Account-neutral Bicep modules under [`infra/`](infra): identity, container registry, key vault,
observability, a generic Container App, and private blob storage. See
[`infra/README.md`](infra/README.md).

**How capability repositories will consume versioned modules is deliberately unresolved.** No Git
submodules have been introduced, nothing has been published to a registry, and the modules have not
been copied back into any capability. The candidate mechanisms and the decision criteria are
documented in `infra/README.md`.

---

## Development

```bash
npm install
npm run typecheck
npm run test:coverage
npm run build
npm run registry:validate
npm run package:smoke
npm run release:check
npm run openapi:emit
npm run metadata:validate
```

Coverage floor: 80% lines, 80% functions, 80% statements, 70% branches.

`package:smoke` packs all four package candidates, exercises isolated consumers outside this
repository, performs real external npm installs for Registry and Agent Kit, and builds a
deterministic installed Agent Kit composition. `release:check` asserts four-package lockstep,
exact internal dependencies, publication metadata, and development publication guards. Neither
publishes anything.

---

## Capability workflows

Thin TypeScript capability repositories can consume the platform's reusable CI, security, and
single-package npm release workflows while retaining their domain-specific integration and
deployment jobs. See [`docs/capability-workflows.md`](docs/capability-workflows.md) for the caller
contracts, permissions, immutable-reference guidance, and Trusted Publishing constraints.

---

## Releasing

Make sure the intended commit is on `main`, then:

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

That's it. The tag is the release version. The
[Publish workflow](.github/workflows/publish.yml) validates and stamps the exact tagged commit,
publishes Runtime, Capability Registry, Agent Kit, and Testkit in dependency-safe order through npm
Trusted Publishing, verifies all four packages from npm, and creates the GitHub Release with
generated notes. Ordinary pushes, pull requests, and merges do not publish. No manifest, lockfile,
changelog, release-note, or release commit is needed.

See [`docs/releasing.md`](docs/releasing.md) for the historical Runtime/Testkit bootstrap, the
pending Registry/Agent Kit bootstrap, and the dry-run and state-machine recovery procedures.

---

## Non-goals for v0

This repository deliberately does **not**:

- migrate AST Summarizer or any other capability,
- modify `agent-tool-server-template` or any sibling repository,
- create `agent-developer-optimization` or any agent repository,
- create a concrete agent product, composition template, or management UI,
- implement a telemetry backend, Application Insights, or Log Analytics provisioning,
- publish unreleased development snapshots or publish merely because a pull request merges,
- deploy infrastructure,
- implement the Vision TypeScript wrapper,
- choose a cross-repository Bicep distribution mechanism,
- introduce Git submodules,
- expose any arbitrary-shell or arbitrary-command interface,
- create a central routing proxy, a universal provider abstraction, or an inheritance hierarchy.

## Next: AST Summarizer migration

AST Summarizer is the planned first real consumer. It will import the runtime's error model,
credential handling, cancellation, semaphore, limits, root boundary, registry, transports, OpenAPI
generation, telemetry seam, and testkit conformance suites, and keep its compiler, projector,
dependency graph, language handling, and file policy entirely to itself.

## License

MIT. See [LICENSE](LICENSE).
