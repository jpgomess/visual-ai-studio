# Architecture Reference

## Layers

1. **Renderer (`src/`)**
   - `src/App.tsx`: Multi-tab studio shell, React Flow canvas, run lifecycle tracking, and `model_ref` double-click navigation.
   - `src/components/ProjectHub.tsx` & `ProjectSidebar.tsx`: Recent projects hub, folder tree, and run history sidebar.
   - `src/components/PipelineNode.tsx` & `NodeInspector.tsx`: Custom React Flow nodes with live shape badges and parameter forms for all 13 node kinds.
   - `src/components/RunsModal.tsx`: Side-by-side run comparison charts, inference tester, and `.py` code preview/export.
   - `src/utils/shapeInference.ts`: Topological-sort tensor shape propagation (`[B, C, H, W]` / `[B, F]`) and mismatch detection.
   - `src/utils/pytorchCodegen.ts`: Converts `FlowDocument` (and resolved `model_ref` subgraphs) into standalone PyTorch `nn.Module` + training scripts.

2. **Electron Main & Preload (`electron/`)**
   - `electron/main.ts`: Window lifecycle, native dialogs, Python/PyTorch detection, training process runner + simulation fallback, and inference runner.
   - `electron/projectStore.ts`: Filesystem CRUD for projects, folders, `.model.vai.json` / `.train.vai.json` flows, and `runs/<runId>/run.json`.
   - `electron/preload.ts`: Context-isolated `window.electronAPI` bridge (typed in `src/global.d.ts`).

3. **Python PyTorch Backend (`backend/`)**
   - `backend/train.py`: Builds `VisualGraphModule(nn.Module)` dynamically from the DAG JSON (`LazyLinear`, `LazyConv2d`, `Add`, `Concat`, nested `model_ref`), loads `csv` / `ImageFolder` / `synthetic` datasets, trains with `Adam`/`AdamW`/`SGD` + schedulers + early stopping, emits JSON-lines to stdout, and saves `best.pt` / `last.pt`.
   - `backend/infer.py`: Loads a saved checkpoint and `pipeline.json` to run inference on feature rows.
