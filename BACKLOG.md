# Backlog — Visual AI Studio

Simple kanban. Every item should be implemented, verified and committed before the next one starts.

Legend: `[ ]` todo · `[~]` in progress · `[x]` done

## Decisions taken

| Date       | Decision                                                              | Reason                                                                                                                         |
| ---------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-07 | `src/types/pipeline.ts` is the only contract source                   | Renderer, Electron and Python must agree on node kinds and IPC payloads; duplicating types causes silent drift.                |
| 2026-12-07 | Projects stay as human-readable folders on disk                       | Researchers can inspect, diff and version their experiments; no database lock-in. ADR-0001.                                    |
| 2026-12-07 | Simulation is a first-class fallback, clearly labelled                | The app must not break when Python/PyTorch is absent; simulated results must never look real.                                  |
| 2026-12-07 | Two flow kinds: Architecture (`.model`) and Training (`.train`)       | A reusable network DAG can be referenced by many training runs; keeps concerns separate. ADR-0002.                             |
| 2026-12-07 | Runs are immutable snapshots (`run.json`, `best.pt`, `last.pt`)       | Comparing and reproducing experiments requires history that later edits cannot rewrite.                                        |
| 2026-12-07 | Work areas group `models/`, `jobs/` and `datasets/` under `projetos/` | Keeps parallel experiment lines separate while allowing shared models. ADR-0002.                                               |
| 2026-12-07 | Git work happens on `feat/` or `fix/` branches, never on `main`       | `main` stays releasable; small reviewed merges keep history readable.                                                          |
| 2026-12-10 | SynthGraph (Stitch) is the visual source of truth                     | The light technical IDE in `docs/design/` supersedes the dark studio theme and the earlier reference screenshots. `DESIGN.md`. |

## Current status (2026-12-10)

The v0.2 research workspace is implemented: disk projects, folder tree, dual flows, live shape inference, run history/comparison, inference runner and `.py` export. The v0.3 shell splits the app into `ProjectHome` and `FlowEditor`, introduces work areas (`projetos/<name>/{models,jobs,datasets}` plus `shared/models`) and rebuilds the home as master-detail with area tabs and creation modals. The visual redesign to SynthGraph stays pending.

- [x] Port the agent workflow practices from MyFinance (git flow, glossary, ADRs, product/design docs).
- [x] Add Prettier, ESLint and Vitest to the quality gate.
- [x] Split `App.tsx` into `ProjectHome` and `FlowEditor`.
- [x] Introduce work-area scaffolding in `electron/projectStore.ts`.
- [x] Rename the `workareas/` disk root to `projetos/` with migration on open (ADR-0002 amendment).
- [ ] Adopt the SynthGraph light shell, tokens and typography from `DESIGN.md`.
- [ ] Remove the now-unused `src/components/ProjectSidebar.tsx` if no flow still needs it.
- [ ] Migrate older projects that still use top-level `models/` and `pipelines/`.
- [ ] Add tests for `pytorchCodegen.ts` and `projectStore.ts`.

## Next milestones

### Milestone 1 — Richer model and data inspection

- Dataset preview (CSV columns/head, ImageFolder class distribution) in the Dataset inspector.
- Confusion matrix and per-class metrics in `RunsModal`.
- Nested composite blocks editable in their own tab.

### Milestone 2 — Advanced training and export

- ONNX and TorchScript export.
- Hyperparameter sweeps logged as linked runs.
- Multiple `Output` heads and weighted losses.

### Milestone 3 — Developer experience and packaging

- `electron-builder` installers for Windows/macOS/Linux with optional bundled Python.
- Integration test that runs a simulated training end to end.
