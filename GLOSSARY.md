# Glossary — Visual AI Studio

Domain terms used in the UI, the code, the tests and the docs. When a term below has a Portuguese UI label, the UI keeps that label; code and docs use the English term.

## Workspace

### Project (Projeto)

A real folder on disk containing `project.vai.json`, work areas, shared models and `runs/`. A project is the unit opened from the Project Hub. It is never stored inside a database.

### Work Area (Área de Trabalho)

A named subfolder under `projetos/<name>/` that groups one line of experiments. Every work area owns `models/`, `jobs/` and `datasets/`. A project starts with `Experimentos_Base`.

### Shared models

Reusable architecture flows under `shared/models/`. A model placed here is available to every work area through a `Model Ref` node.

### Job

The runnable unit of work: a Training Flow shown in the **Jobs** area of the project home with its stage, status, validation metrics and a way to open its canvas. The UI label stays `Jobs`.

### Model (Modelo)

An Architecture Flow listed in the **Models** area, or an imported/trained weight set attached to one. Opening a model shows its graph and parameter count. The UI label is `Modelos`.

### Dataset

A versioned, split-ready data artifact listed in the **Datasets** area. Per ADR-0003 it carries an explicit schema — sample shape, dtype, axis semantics, target specification, splits and statistics — plus its provenance (import, derivation or generation, with parameters and seed). Until that migration lands, a dataset exists only as fields on a `Dataset` node inside a Training Flow (path, source type, split), with no schema or version.

### Dataset version

An immutable identifier (`dataset@version` + fingerprint) referencing one exact dataset manifest and its data. Jobs and runs reference a version, never a bare file path, so a run keeps meaning the same data forever (ADR-0003).

### Generator (plugin)

A parameterized producer of datasets that declares typed parameters (bounds, defaults) and its output schema in a manifest; the app renders the parameter form and preview from it. Generators are plugins, not core features and not canvas nodes composed of array operations (ADR-0003). The seismic synthetic-volume generator is a future plugin and stress case, not part of the core.

### Job canvas (Canvas do Job)

The editor for one Job: a 48 px command bar with the flow title and **Edit Graph / Training / Evaluation** tabs, a component library, the React Flow canvas and the node inspector. It is entered by opening a Job, not by opening a project.

### Project Hub

The welcome screen listing recent projects and offering "new project". It is not part of a project.

## Flows

### Flow (Fluxo)

A JSON document describing a graph. Two kinds exist: **Architecture Flow** and **Training Flow**. Each open flow is a tab in the editor.

### Architecture Flow

A `.model.vai.json` document that describes a reusable neural network DAG (`Input`, `Dense`, `Conv2D`, `BatchNorm`, `Dropout`, `Flatten`, `Add`, `Concat`, `Output`). Referenced by a Training Flow.

### Training Flow

A `.train.vai.json` document that wires `Dataset` → `Preprocess` → layers or `Model Ref` → `Trainer`. Saved under `jobs/` inside a work area.

### Node (Nó)

One block in a flow. Its payload is a discriminated union in `src/types/pipeline.ts`; adding a node kind is a contract change.

### Model Ref

A node in a Training Flow that points to an Architecture Flow by relative path. Double-clicking it opens the referenced architecture in a new tab.

## Execution

### Run (Execução)

One immutable training execution stored in `runs/<runId>/run.json`, together with `best.pt` and `last.pt`. Runs are compared side by side and are never edited.

### Run snapshot

The frozen copy of the flow graph and resolved models stored inside a Run, so later edits cannot rewrite history.

### Checkpoint

A saved PyTorch state (`best.pt`, `last.pt`) produced by a Run. Checkpoints can be exported to disk.

### Simulation fallback

A realistic training/inference simulation used when Python/PyTorch is unavailable. It must never be presented as real training.

## Types and shapes

### Shape

The tensor dimensions inferred for a node, displayed as `[B, ...]`, e.g. `[B, 3, 64, 64]`.

### Shape inference

Topological propagation of Shapes through a flow (`src/utils/shapeInference.ts`). It reports mismatches such as 2D input into `Dense` or `Add` with different shapes.

### Cycle

A loop in a flow graph. Shape inference marks every node it cannot reach in topological order as a cycle.
