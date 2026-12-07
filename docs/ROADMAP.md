# Roadmap & Multi-Agent Handoff

## Implemented (Current State)

- **v0.1 — Initial Prototype**: Electron + Vite + React Flow canvas, basic MLP/CNN nodes, simulated & PyTorch training, live SVG charts, `.pt` export.
- **v0.2 — Research Workspace**:
  - Disk-based Projects & Folder Tree (`ProjectHub`, `ProjectSidebar`, `projectStore.ts`).
  - Dual Flow types: **Architecture DAGs** (`*.model.vai.json` with `Add`/`Concat` skip connections) and **Training Pipelines** (`*.train.vai.json` with `Dataset`, `Preprocess`, `Model Ref`, `Trainer`).
  - Double-click `Model Ref` node to open the referenced architecture in a new tab.
  - Real-time tensor shape inference & mismatch warnings (`shapeInference.ts`).
  - Immutable Run history (`runs/<runId>/run.json`, `best.pt`, `last.pt`), side-by-side Run comparison, Inference runner, and standalone PyTorch `.py` export (`pytorchCodegen.ts`).

## Planned (Next Milestones)

### Milestone 1: Richer Model & Data Inspection
- **Dataset Preview**: Inspect CSV columns/head and ImageFolder class distribution inside the Dataset inspector.
- **Confusion Matrix & Per-Class Metrics**: Compute and render confusion matrix / ROC-AUC in `RunsModal` after evaluation.
- **Nested Composite Blocks**: Allow grouping selected nodes into a reusable sub-block and double-clicking to edit its internal flow in a tab.

### Milestone 2: Advanced Training & Export
- **ONNX & TorchScript Export**: Export trained models directly to `.onnx` and `.torchscript` from `backend/train.py`.
- **Hyperparameter Sweeps**: Grid/random search over LR, batch size, and architecture variants, logging each trial as a linked Run.
- **Custom Loss / Multi-Output Heads**: Support multiple `Output` nodes and weighted losses in `VisualGraphModule`.

### Milestone 3: Developer Experience & Packaging
- **Automated Tests**: Unit tests for `shapeInference.ts`, `pytorchCodegen.ts`, and `projectStore.ts`, plus Python `pytest` for `VisualGraphModule`.
- **Electron Builder Packaging**: Windows/macOS/Linux installers (`electron-builder`) with optional bundled Python environment.
