# Architecture Reference

> **Verified status (2026-12-17):** the layout below describes the intended architecture. Milestone 0 repairs have landed (training events broadcast to all windows via `electron/windowBroadcast.ts`; backend scripts resolved via `electron/backendPath.ts`; packaged flow windows load `dist/index.html`; probe-based Python detection) and backend integration tests pass, but the manual GUI smoke test is still pending — see `docs/ROADMAP.md` → "Verified state" before trusting any flow as runnable. Dataset versioning target: ADR-0003.

## Layers

1. **Renderer (`src/`)**
   - `src/App.tsx`: Studio shell and orchestration. Owns project state, tabs, canvas state, run lifecycle and the switch between project home and flow editor.
   - `src/components/ProjectHub.tsx`: Recent-project welcome screen (open, create, demo mode).
   - `src/components/ProjectHome.tsx`: Project home — 256 px project sidebar with the `Projetos` tree, Jobs / Modelos / Datasets area tabs, summary cards, jobs table and, below it, a selection-scoped job detail panel (Info / Logs / Curvas / Runs / Inferência tabs). Job statistics, run history and inference live here; the job canvas is parameterization plus execute/stop only.
   - `src/components/FlowEditor.tsx`: Job canvas — command bar with the flow mode tabs, component library, React Flow canvas, node inspector and training panel for an open flow.
   - `src/components/NodeInspector.tsx` & `PipelineNode.tsx`: Custom React Flow node with live shape badges and parameter forms for every node kind.
   - `src/components/TrainingPanel.tsx` (`TrainingCurves` / `TrainingLogs` / `RunCompareChart`) and `src/components/InferenceTester.tsx`: curves, logs, run comparison and inference UI reused by the home job detail panel. (The former `RunsModal` was dissolved into these; `.py` export stays on the job canvas.)
   - `src/utils/shapeInference.ts`: Topological-sort tensor shape propagation (`[B, C, H, W]` / `[B, F]`) and mismatch detection.
   - `src/utils/pytorchCodegen.ts`: Converts a `FlowDocument` (and resolved `model_ref` subgraphs) into standalone PyTorch `nn.Module` + training scripts.

2. **Electron Main & Preload (`electron/`)**
   - `electron/main.ts`: Window lifecycle, native dialogs, Python/PyTorch detection, training process runner + simulation fallback, and inference runner.
   - `electron/projectStore.ts`: Filesystem CRUD for projects, work areas (`projetos/<name>/{models,jobs,datasets}`), shared models (`shared/models`), flows and `runs/<runId>/run.json`.
   - `electron/preload.ts`: Context-isolated `window.electronAPI` bridge (typed in `src/global.d.ts`).

3. **Python PyTorch Backend (`backend/`)**
   - `backend/train.py`: Builds `VisualGraphModule(nn.Module)` dynamically from the DAG JSON (`LazyLinear`, `LazyConv2d`, `Add`, `Concat`, nested `model_ref`), loads `csv` / `ImageFolder` / `synthetic` datasets, trains with `Adam`/`AdamW`/`SGD` + schedulers + early stopping, emits JSON-lines to stdout, and saves `best.pt` / `last.pt`.
   - `backend/infer.py`: Loads a saved checkpoint and `pipeline.json` to run inference on feature rows.

## Renderer shell

The target shell follows the SynthGraph design in [`DESIGN.md`](../DESIGN.md), sourced from the Stitch exports in `docs/design/`:

- **Project home:** 48 px command bar, project sidebar, area tabs (Jobs / Modelos / Datasets), summary cards and tables.
- **Job canvas:** command bar with Edit Graph / Training / Evaluation tabs, 256 px component library, fluid graph canvas with a 40 px sub-toolbar, 320 px inspector.

`src/index.css` still carries the previous dark token set; the light SynthGraph token migration is tracked in [`ROADMAP.md`](ROADMAP.md) and changes no type or IPC contract.

## Project layout on disk

```
<Projeto>/
├── project.vai.json
├── projetos/
│   └── <Área>/
│       ├── models/   # *.model.vai.json
│       ├── jobs/     # *.train.vai.json
│       └── datasets/ # data references / fixtures
├── shared/
│   └── models/       # architectures shared across work areas
└── runs/
    └── <runId>/
        ├── run.json
        ├── best.pt
        └── last.pt
```

Projects created before ADR-0002 may still use top-level `models/` and `pipelines/`; they open as legacy folders and are not migrated automatically. Projects created with the old `workareas/` root are migrated to `projetos/` when opened.

## Contracts

`src/types/pipeline.ts` is the single source of truth. A new node kind or IPC payload must change, in the same commit:

- `src/types/pipeline.ts`
- `electron/preload.ts`
- `electron/main.ts`
- `src/global.d.ts`
- `backend/train.py` (when the Python graph builder is affected)

## Rules

- The renderer never imports Node `fs`; all disk access goes through `window.electronAPI`.
- `electron/` imports from `src/` are type-only (see `tsconfig.electron.json`).
- Simulation must reproduce the real file layout and event stream.
