# Roadmap & Multi-Agent Handoff

## Implemented (Current State)

- **v0.1 — Initial Prototype**: Electron + Vite + React Flow canvas, basic MLP/CNN nodes, simulated & PyTorch training, live SVG charts, `.pt` export.
- **v0.2 — Research Workspace**:
  - Disk-based projects & folder tree (`ProjectHub`, `projectStore.ts`).
  - Dual flow types: **Architecture DAGs** (`*.model.vai.json` with `Add`/`Concat` skip connections) and **Training Pipelines** (`*.train.vai.json` with `Dataset`, `Preprocess`, `Model Ref`, `Trainer`).
  - Double-click `Model Ref` node to open the referenced architecture in a new tab.
  - Real-time tensor shape inference & mismatch warnings (`shapeInference.ts`).
  - Immutable Run history (`runs/<runId>/run.json`, `best.pt`, `last.pt`), side-by-side Run comparison, Inference runner, and standalone PyTorch `.py` export (`pytorchCodegen.ts`).
- **v0.3 — Work Areas & Studio Shell** (in progress):
  - `ProjectHome` dashboard and `FlowEditor` split out of the monolithic `App.tsx`.
  - Work areas: `projetos/<name>/{models,jobs,datasets}` plus `shared/models` (ADR-0002).
  - Work-area scaffolding in `projectStore.ts`; project home is the default view after opening a project.
  - Project home rebuilt as master-detail: `Projetos` tree sidebar, Jobs / Modelos / Datasets tabs, selection-scoped run table, and creation modals instead of inline bars.
  - Disk root renamed `workareas/` → `projetos/`; older projects migrate on open and rewrite `workareas/` paths (ADR-0002 amendment).

## Planned (Next Milestones)

### Milestone 0 — SynthGraph redesign (next)

- Adopt the light SynthGraph tokens and the Archivo / Lato / Source Code Pro stack from [`DESIGN.md`](../DESIGN.md).
- Project home: project sidebar with project cards, Jobs / Modelos / Datasets tabs, summary cards and data tables.
- Job canvas: component library grouped by node category, 40 px canvas sub-toolbar and a structured node inspector.
- Keep `src/types/pipeline.ts` and the IPC contract unchanged during the restyle.

### Milestone 1: Richer Model & Data Inspection

- **Dataset Preview**: Inspect CSV columns/head and ImageFolder class distribution inside the Dataset inspector.
- **Confusion Matrix & Per-Class Metrics**: Compute and render confusion matrix / ROC-AUC in `RunsModal` after evaluation.
- **Nested Composite Blocks**: Allow grouping selected nodes into a reusable sub-block and double-clicking to edit its internal flow in a tab.

### Milestone 2: Advanced Training & Export

- **ONNX & TorchScript Export**: Export trained models directly to `.onnx` and `.torchscript` from `backend/train.py`.
- **Hyperparameter Sweeps**: Grid/random search over LR, batch size, and architecture variants, logging each trial as a linked Run.
- **Custom Loss / Multi-Output Heads**: Support multiple `Output` nodes and weighted losses in `VisualGraphModule`.

### Milestone 3: Developer Experience & Packaging

- **Automated Tests**: Unit tests for `shapeInference.ts`, `pytorchCodegen.ts`, and `projectStore.ts`, plus Python `pytest` for `VisualGraphModule`. `shapeInference.ts` is covered first.
- **Legacy Project Migration**: Move top-level `models/` and `pipelines/` into `projetos/`.
- **Electron Builder Packaging**: Windows/macOS/Linux installers (`electron-builder`) with optional bundled Python environment.

## Handoff Notes

- Start every session by reading `AGENTS.md`, `GLOSSARY.md` and the ADRs that touch your area.
- Work on a `feat/` or `fix/` branch; never commit on `main`.
- Run `npm run format:check && npm run lint && npm run typecheck && npm run build` before declaring work done.
- Update this file and `BACKLOG.md` when a milestone moves.
