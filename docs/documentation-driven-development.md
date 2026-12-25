# Documentation-driven development (pilot)

This advisory standard makes intended behavior reviewable before implementation. It does not add a
CI gate or turn observed behavior into an approved product decision. The
[Platform system map](platform-specification.md) is the first application.

## Authority, identity, and versions

- The owning repository approves its contracts. Link to its canonical spec, schemas and tests
  rather than copying another repository's tool contracts or routing policy. This repository owns
  shared Platform mechanics; capability owners own domain behavior and tool routing; agent owners
  own cross-capability policy.
- A human-readable rule explains intent and examples; the linked versioned schema or interface
  defines its machine-readable shape. Tests are evidence, not independent product approval. If
  sources disagree, record the discrepancy and ask the owner; do not silently pick a new decision.
- Assign each rule a stable, repository-local ID, such as `PLAT-VISION-001`. Never reuse an ID for
  a different rule. Amend compatible clarification under the same ID; for a replacement or
  breaking change, retain the old rule and its status, assign a new ID, and link both. Record the
  owner and effective revision/version. Lifecycle is `proposed`, `supported`, `deprecated`, or
  `retired`; use `unassigned` for an observation whose intended status has not been approved.
  Only the owner can establish supported intent or approve a lifecycle change; implementation
  and tests alone do not do so.
- State the revision or release the evidence describes. `main`, a released package, and a
  consumer's exact dependency or workflow pin are different authorities: an unreleased change on
  `main` does not update a consumer. Record affected owners, versions and migration/compatibility
  implications for cross-repository changes. Follow the existing
  [tag-authoritative release process](releasing.md); this pilot does not change it.

## Rule template

Use this compact template for each new or materially changed rule, linking existing authoritative
material instead of duplicating it:

```text
ID and title:
Owner; lifecycle (unassigned / proposed / supported / deprecated / retired); revision or version:
Behavior; scope and prerequisites:
Side effects:
Failures and recovery:
Acceptance examples (input/context -> observable result):
Authority and evidence: spec/schema, source, tests; or a named evidence gap:
Open decisions / discrepancies:
```

Acceptance examples include both the expected path and relevant negative or missing-prerequisite
case. Explain what the evidence does not establish. A proposal remains proposed until its owner
approves it; an implementation or passing test alone does not grant approval.

## Coverage: lifecycle, decisions and evidence

Track lifecycle independently from evidence (`verified`, `partial`, or `missing`), and record
unresolved decisions separately. A verified observation is not necessarily supported intent, and a
deprecated rule can still have verified evidence. For example:

| Rule                    | Lifecycle  | Evidence | Decision / explanation                                                                                                              |
| ----------------------- | ---------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| PLAT-VISION-001         | unassigned | partial  | Observed selection and no-evidence Prepare have tests; owner approval of this rule and live execution evidence are not established. |
| Example proposed change | proposed   | missing  | Owner decision on the delta is open; no executable acceptance test exists yet.                                                      |
| Example deprecated rule | deprecated | verified | Owner approved deprecation in release X; a regression test verifies the rule still applies until removal in release Y.              |

These are documentation statuses, not runtime state names. The
[coverage map and worked example](platform-specification.md) name the actual evidence and gaps.

## Contributor workflow

1. Locate the owner and existing contract, machine-readable definitions, tests and affected
   versions. Record the reviewed base revision and any overlapping work.
2. For a behavior change, write the proposed rule delta and concrete positive and negative
   acceptance examples **before** implementation. Request owner decisions for ambiguity; label
   proposals and discrepancies explicitly.
3. Implement and verify against those examples. For a bug fix, first capture the intended rule and
   a failing example; if intent is disputed, mark drift unresolved instead of defining a bug by
   current behavior alone. For an internal refactor, explain why externally observable behavior is
   unchanged and identify regression evidence.
4. In the same PR update the spec, examples and operational guidance affected by the change.
   Record tests/checks run, unverified cases, gaps, ambiguous decisions, and cross-repository owners
   and version pins. For drift, link both competing claims and evidence, name the owner, and leave
   resolution open until approved.

Apply effort proportionately:

| Area           | Minimum focus                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Platform       | Shared public APIs, schemas, compatibility, failures and representative conformance/contract tests.                           |
| Capabilities   | Link to each owner's domain inputs, effects, safety and tests; do not reproduce the capability contract here.                 |
| Agents         | Link to the owning agent's selection, cross-capability routing and evaluation; Platform describes composition mechanics only. |
| Templates      | Document generated starter expectations, version pins and migration guidance with the template owner.                         |
| Source catalog | Link the standalone discovery catalog and its owner; distinguish it from Platform Registry entries and consumer pins.         |
| Operations     | Link deployment, release and workflow runbooks; document prerequisites, failure recovery and approval boundaries.             |

These checks are advisory during the pilot; existing CI and approval requirements remain unchanged.
