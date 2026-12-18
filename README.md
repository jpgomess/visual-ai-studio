# Visual AI Studio

Desktop application for **no-code visual creation, training, evaluation, and export of PyTorch AI models**, designed for AI researchers.

> **Status (2026-12-17):** pre-alpha. The shell, canvas, disk projects and shape inference are in place. An audit found end-to-end training broken (events not delivered to flow windows, backend script path, packaged dev-URL bug, Windows Python detection); the Milestone 0 fixes have landed and backend integration tests pass with a real PyTorch checkpoint, but the manual GUI smoke test (train from a flow window) is still pending. See [`docs/ROADMAP.md`](docs/ROADMAP.md) under "Verified state". Dataset versioning is defined in ADR-0003.

## Features

- **Project Hub & Disk Workspaces**: Projects live as real folders on disk (`project.vai.json`, `projetos/<área>/{models,jobs,datasets}`, `shared/models`, `runs/<runId>/`).
- **Dual-Flow Research Workflow**:
  - **Architecture Flows (`.model.vai.json`)**: Build reusable neural network DAGs (`Input`, `Dense`, `Conv2D`, `BatchNorm`, `Dropout`, `Flatten`, `Add` skip connections, `Concat`, `Output`).
  - **Training Flows (`.train.vai.json`)**: Connect `Dataset` (`CSV`, `ImageFolder`, `Synthetic`) -> `Preprocess` -> inline layers or **`Model Ref`** (double-click to open the referenced architecture in a new tab) -> `Trainer`.
- **Live Tensor Shape Inference**: Real-time `[B, ...]` shape badges and dimension-mismatch warnings on every node.
- **Experiment Tracking & Comparison**: Immutable run snapshots (`run.json`, `best.pt`, `last.pt`), side-by-side metric comparison, inference runner, and standalone PyTorch `.py` code export.
- **Simulation Fallback**: runs a realistic training/inference simulation when Python/PyTorch is not installed locally (event delivery to flow windows fixed; GUI smoke test pending — see Status above).

## Getting Started

```bash
npm install
npm run dev
```

For real PyTorch training and inference, install Python 3.10+ and:

```bash
pip install -r backend/requirements.txt
```

## Scripts

- `npm run dev`: Start Vite + Electron in development mode.
- `npm run typecheck`: Typecheck both renderer (`tsconfig.json`) and Electron main/preload (`tsconfig.electron.json`).
- `npm run build`: Typecheck and build production bundles (`dist/` and `dist-electron/`).
