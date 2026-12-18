# Backlog — Visual AI Studio

Simple kanban. Every item should be implemented, verified and committed before the next one starts.

Legend: `[ ]` todo · `[~]` in progress · `[x]` done

## Decisions taken

| Date       | Decision                                                              | Reason                                                                                                                                                                                  |
| ---------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-07 | `src/types/pipeline.ts` is the only contract source                   | Renderer, Electron and Python must agree on node kinds and IPC payloads; duplicating types causes silent drift.                                                                         |
| 2026-12-07 | Projects stay as human-readable folders on disk                       | Researchers can inspect, diff and version their experiments; no database lock-in. ADR-0001.                                                                                             |
| 2026-12-07 | Simulation is a first-class fallback, clearly labelled                | The app must not break when Python/PyTorch is absent; simulated results must never look real.                                                                                           |
| 2026-12-07 | Two flow kinds: Architecture (`.model`) and Training (`.train`)       | A reusable network DAG can be referenced by many training runs; keeps concerns separate. ADR-0002.                                                                                      |
| 2026-12-07 | Runs are immutable snapshots (`run.json`, `best.pt`, `last.pt`)       | Comparing and reproducing experiments requires history that later edits cannot rewrite.                                                                                                 |
| 2026-12-07 | Work areas group `models/`, `jobs/` and `datasets/` under `projetos/` | Keeps parallel experiment lines separate while allowing shared models. ADR-0002.                                                                                                        |
| 2026-12-07 | Git work happens on `feat/` or `fix/` branches, never on `main`       | `main` stays releasable; small reviewed merges keep history readable.                                                                                                                   |
| 2026-12-10 | SynthGraph (Stitch) is the visual source of truth                     | The light technical IDE in `docs/design/` supersedes the dark studio theme and the earlier reference screenshots. `DESIGN.md`.                                                          |
| 2026-12-17 | Datasets are versioned artifacts; generators are plugins              | A dataset must carry an explicit schema and be referenceable as `dataset@version` by jobs/runs (ADR-0003). The geophysics notebook is parked as a future stress case, not the template. |

## Current status (2026-12-17, audited)

End-to-end audit findings (details in `docs/ROADMAP.md`): build/typecheck pass and the 15 existing tests pass, but **training does not run end to end**. Training events are sent only to the main window while flows train in separate windows with no listener; the `backend/train.py` path is off by one directory level from `dist-electron/electron/`; packaged flow windows ignore their `baseUrl` and always load the dev server; and Windows Python detection can pick the Microsoft Store stub and never finds a PyTorch. The previous "v0.2 is implemented" claim is retracted: the shell, canvas, disk projects, work areas and shape inference exist and connect visually, but import → process → model → train does not complete, and runs/comparison/inference/export are unverified until the slice is repaired.

- [x] Port the agent workflow practices from MyFinance (git flow, glossary, ADRs, product/design docs).
- [x] Add Prettier, ESLint and Vitest to the quality gate.
- [x] Split `App.tsx` into `ProjectHome` and `FlowEditor`.
- [x] Introduce work-area scaffolding in `electron/projectStore.ts`.
- [x] Rename the `workareas/` disk root to `projetos/` with migration on open (ADR-0002 amendment).
- [x] Route training events to all windows and add a training listener to `FlowWindowView` (epochs, logs, done/error, run saving). Broadcast/path helpers unit-tested in `electron/milestone0.test.ts`.
- [x] Fix `backend/train.py` / `backend/infer.py` resolution from `dist-electron/electron/` (dev and packaged layouts, plus `extraResources` fallback).
- [x] Make `createFlowWindow` use the packaged `dist/index.html` URL when not in dev.
- [x] Harden `detectPython` on Windows: probe candidates (incl. `VISUAL_AI_PYTHON` override and Miniconda envs), skip the Store stub, report "Python without PyTorch" clearly. Dedicated venv with PyTorch CPU created outside the repo (`miniconda3/envs/visual-ai`).
- [x] Python integration tests: `backend/tests/test_train_smoke.py` trains synthetic + CSV specs to real checkpoints and runs inference from a checkpoint (passes with torch 2.16.0+cpu).
- [x] Manual Electron GUI smoke test: import CSV (Iris) → build model → train from a flow window with real PyTorch (`examples/iris-classification/`). Passed 2026-12-17 after fixing training-panel visibility, the flow-window Runs modal, and home run-list refresh. The simulated path shares the same event delivery and did not need a separate GUI pass.
- [ ] Add tests for `pytorchCodegen.ts` and `electron/projectStore.ts`.
- [ ] Adopt the SynthGraph light shell, tokens and typography from `DESIGN.md`.
- [ ] Remove the now-unused `src/components/ProjectSidebar.tsx` if no flow still needs it.
- [ ] Migrate older projects that still use top-level `models/` and `pipelines/`.

## Next milestones

### Milestone 0 — Repair the end-to-end training slice

- The four Electron/Python breaks listed under Current status, plus the integration tests that prove import → train → run record works.

### Milestone 1 — Datasets as versioned artifacts (ADR-0003)

- Dataset manifest/schema (`.dataset.vai.json`), preview and statistics in the Datasets area.
- Jobs and runs reference `dataset@version` + fingerprint; shape inference reads the schema.
- Confusion matrix and per-class metrics in `RunsModal`.

### Milestone 2 — Derive datasets

- High-level transformations materializing new versioned datasets (clean, split, normalize, augment); nested composite blocks.

### Milestone 3 — Generator plugins

- Generator manifest contract (typed parameters + output schema); migrate the random `synthetic` source onto it. Custom-Python node deferred.

### Milestone 4 — 2D segmentation triangulation

- Paired image + mask import, per-pixel output, weighted losses, IoU/Dice.

### Milestone 5 — 3D seismic fault segmentation (parked stress case)

- The notebook under `notebooks/` returns as the hard case: seismic generator plugin, paired volumes, 3D nodes, balanced loss, ROC — in PyTorch only.

### Milestone 6 — Advanced training, export and packaging

- ONNX/TorchScript export, hyperparameter sweeps as linked runs, multiple `Output` heads and weighted losses.
- `electron-builder` installers for Windows/macOS/Linux with optional bundled Python.
