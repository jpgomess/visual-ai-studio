# Roadmap & Multi-Agent Handoff

## Verified state (2026-12-17 audit)

An end-to-end audit on 2026-12-17 superseded the previous "Implemented" claims. What is true today:

- **Builds and checks pass**: `npm run build` and `npm run typecheck` succeed; `npm run lint` reports 0 errors (3 warnings); `npm run test` passes 15 tests — covering only `shapeInference.ts` and connection validation. There are no tests for training, Electron IPC, the Python backend, codegen or project storage.
- **The shell exists**: Electron + Vite + React Flow canvas, disk projects and work areas (`projetos/<name>/{models,jobs,datasets}`, ADR-0002), dual flow kinds (`.model.vai.json` / `.train.vai.json`), shape badges on canvas, and the `ProjectHome` / `FlowEditor` split from the monolithic `App.tsx`. Nodes connect visually.
- **End-to-end training does not work.** Importing a dataset, processing it, building a model and training cannot be completed today. The breaks found, each sufficient on its own:
  1. `sendTrainingEvent` in `electron/main.ts` sends training events only to the main window; flows open in separate windows (`createFlowWindow`) whose `FlowWindowView` registers no training listener at all. A job started in a flow window shows no epochs, logs or completion — real or simulated.
  2. The backend script path is wrong by one directory level: from `dist-electron/electron/`, `../backend/train.py` resolves to the nonexistent `dist-electron/backend/train.py` (same for `infer.py`).
  3. `createFlowWindow` computes a packaged `baseUrl` but ignores it, always loading the Vite dev URL (`http://localhost:5173`) — the lint warning "baseUrl unused".
  4. Python detection on Windows tries only `python`/`py`; on the audit machine `python` is the Microsoft Store stub, `py` does not exist, the Miniconda installation is never considered, and no available Python has PyTorch installed. Real training is therefore never selected; the simulation it falls back to is also invisible in flow windows (break 1).
- **Datasets are not first-class yet**: a dataset is fields on a `Dataset` node inside a Training Flow (path, source type, split), with no schema, version, fingerprint, preview or statistics. ADR-0003 defines the target model.
- **UX code for runs/comparison/inference/export exists**, but it consumes training events and checkpoints that the broken path above cannot reliably produce. Treat those features as unverified until Milestone 0 lands.

**Milestone 0 fixes landed 2026-12-17 (not yet committed):** training events now broadcast to all windows (`electron/windowBroadcast.ts`, unit-tested) and `FlowWindowView` listens and saves runs; backend scripts resolve via `electron/backendPath.ts` (verified against the compiled `dist-electron/electron/` output, where `backend/train.py` now resolves to an existing file); packaged flow windows load `dist/index.html`; `detectPython` probes candidates (env override `VISUAL_AI_PYTHON`, `py -3`, PATH, Miniconda roots and their `envs/*/python.exe` + `Scripts/python.exe`), filters the Microsoft Store stub, and caches the result. A dedicated venv (`miniconda3/envs/visual-ai`, Python 3.13 + torch 2.16.0+cpu — **not** in the repo) provides PyTorch on this machine. Backend integration tests pass (`backend/tests/test_train_smoke.py`: synthetic and CSV classification train to `best.pt`/`last.pt`, inference from checkpoint works). **Manual GUI smoke test passed 2026-12-17** (Iris CSV classification from a flow window, real PyTorch; first attempt exposed three display defects — collapsed training panel, dead Runs button in flow windows, stale home run list — fixed and re-verified by the user). **Still unverified:** packaged build and `pytorchCodegen`/`projectStore` tests.

The SynthGraph visual redesign (light tokens, Archivo/Lato/Source Code Pro from [`DESIGN.md`](../DESIGN.md)) remains pending and is no longer Milestone 0; restoring the functional slice comes first.

## Planned (Next Milestones)

### Milestone 0 — Repair the end-to-end training slice

- Route training events to **all** windows and give `FlowWindowView` its own listener (epochs, logs, done/error, run saving).
- Fix backend script resolution (`train.py`/`infer.py`) from the compiled `dist-electron/electron/` location, in dev and packaged layouts.
- Make `createFlowWindow` honour the packaged `dist/index.html` URL instead of always using the dev server.
- Harden `detectPython`: skip the Microsoft Store stub, consider PATH/Miniconda candidates, and report clearly when Python exists without PyTorch.
- Add the missing tests: `pytorchCodegen.ts`, `projectStore.ts`, a Python `pytest` for `VisualGraphModule`/`train.py` loaders, and an integration test that runs one simulated and one real training end to end.

### Milestone 1 — Datasets as versioned artifacts (ADR-0003)

- **Dataset manifest/schema**: sample shape, dtype, axis semantics, target spec, splits, statistics, origin + parameters + seed, stored as `.dataset.vai.json` under the work area's `datasets/`; jobs and runs reference `dataset@version` + fingerprint.
- **Dataset Preview**: Inspect CSV columns/head, ImageFolder class distribution, and schema/statistics inside the Datasets area and Dataset inspector.
- Shape inference reads the dataset schema instead of the hand-typed `Input` shape.
- **Confusion Matrix & Per-Class Metrics**: Compute and render confusion matrix / ROC-AUC in `RunsModal` after evaluation.

### Milestone 2 — Derive datasets

- High-level transformation pipelines (clean, split, normalize, augment) over an existing dataset, materializing a new versioned dataset; large data stays regenerable from manifest + seed (ADR-0003 hybrid materialization).
- **Nested Composite Blocks**: Allow grouping selected nodes into a reusable sub-block and double-clicking to edit its internal flow in a tab.

### Milestone 3 — Generator plugins

- **Generator manifest contract**: a plugin declares typed parameters (bounds, defaults) and its output schema; the app renders the form and preview from the manifest.
- Migrate the current random `synthetic` source onto that contract as the trivial built-in generator.
- A custom-Python code node stays deferred until this system is proven.

### Milestone 4 — Triangulate with 2D segmentation

- Paired image + mask datasets (imported folders), per-pixel output head, weighted losses, IoU/Dice metrics — proving the generic abstractions before any 3D work.

### Milestone 5 — 3D seismic fault segmentation (parked stress case)

- The notebook in `notebooks/fault-segmentation-2d-seismic/` (misnamed: the model is 3D) returns as the hard case, not the template: seismic generator as an external plugin, paired 128³ volumes, `Conv3D`/pooling/upsampling nodes, balanced loss, ROC evaluation — all ported to PyTorch, no TensorFlow/Keras in the core.

### Milestone 6 — Advanced Training, Export & Packaging

- **ONNX & TorchScript Export**: Export trained models directly to `.onnx` and `.torchscript` from `backend/train.py`.
- **Hyperparameter Sweeps**: Grid/random search over LR, batch size, and architecture variants, logging each trial as a linked Run.
- **Custom Loss / Multi-Output Heads**: Support multiple `Output` nodes and weighted losses in `VisualGraphModule`.
- **Legacy Project Migration**: Move top-level `models/` and `pipelines/` into `projetos/`.
- **Electron Builder Packaging**: Windows/macOS/Linux installers (`electron-builder`) with optional bundled Python environment.
- **SynthGraph redesign**: light shell, tokens and typography from `DESIGN.md`, without changing the then-current contracts.

## Handoff Notes

- Start every session by reading `AGENTS.md`, `GLOSSARY.md` and the ADRs that touch your area.
- Work on a `feat/` or `fix/` branch; never commit on `main`.
- Run `npm run format:check && npm run lint && npm run typecheck && npm run build` before declaring work done.
- Update this file and `BACKLOG.md` when a milestone moves.
