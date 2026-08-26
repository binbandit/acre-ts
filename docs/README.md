# Acre CLI Specification Pack — v2 Supplement

This pack extends the original implementation-grade Acre v1 specification without changing its product behaviour.

## Normative source order

1. `ACRE_COMMAND_SPEC.md` defines public behaviour, safety, state, flows, flags, exit codes, and JSON intent.
2. `ACRE_COMMAND_PSEUDOCODE.md` translates that behaviour into language-neutral implementation logic. When prose could be read more than one way, this file makes the decision explicit.
3. `ACRE_GIT_PRIMITIVES.md` defines the only Git/provider operations command services may call.
4. `ACRE_OUTPUT_CATALOG.yaml` defines exact human copy and presentation markup. Message IDs are stable and are referenced from pseudocode.
5. `ACRE_POSITIVE_OUTPUTS.md` is a human-readable gallery of every success, no-op, warning, prompt, and delayed-progress variant.
6. `ACRE_MACHINE_OUTPUTS.md` defines exact JSON and raw success contracts.
7. `ACRE_RENDERING_MARKUP.md` defines how pseudo-HTML style tags map to terminal rendering and how they are stripped.

No command in this supplement fetches, pushes, pulls, switches, resets, or mutates beyond what the original specification allows.

## Implementation rule

Command services return typed results and stable message IDs. They never build ANSI strings, parse human output, or expose raw Git stderr as Acre copy. Renderers apply the templates and markup from the catalogue.

## Implementation references

- `ARCHITECTURE.md` explains the TypeScript module boundaries, mutation safety model, and shell handoff protocol.
- `IMPLEMENTATION_STATUS.md` maps every public command and contract to source files and tests.
