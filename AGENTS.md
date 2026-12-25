# Agent instructions

- Follow [CONTRIBUTING.md](CONTRIBUTING.md) and the advisory
  [documentation-driven development standard](docs/documentation-driven-development.md).
- Before changing behavior, locate its owning contract and write the proposed specification delta
  and acceptance examples; implement and verify against them. Do not treat observed behavior as
  an approved decision.
- Update affected documentation, examples and operational guidance in the same PR. Identify
  cross-repository owners and versions; for internal changes explain why behavior is unchanged.
- Report evidence, checks, gaps and unresolved decisions. Preserve capability domain contracts and
  agent routing policy in their owning repositories.
