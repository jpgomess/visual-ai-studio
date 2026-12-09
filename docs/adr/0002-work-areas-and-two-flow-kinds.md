# ADR-0002 — Work areas and two flow kinds

- **Status:** accepted
- **Date:** 2026-12-07

## Context

A project can hold several independent experiment lines (baselines, ablations, dataset variants). A flat `models/` + `pipelines/` layout mixes them. At the same time, a network architecture is reusable across many training runs, so it should not be duplicated inside each pipeline.

## Decision

1. A project is organised as:
   - `projetos/<name>/models/` — architecture flows owned by that line
   - `projetos/<name>/jobs/` — training flows (the executable experiment)
   - `projetos/<name>/datasets/` — data references and fixtures
   - `shared/models/` — architectures available to every work area
   - `runs/<runId>/` — immutable execution history
2. Every project starts with `Experimentos_Base`, scaffolded by `createProject` and by `createFolder('projetos', name)`.
3. There are two flow kinds. **Architecture Flow** (`.model.vai.json`) is a reusable DAG. **Training Flow** (`.train.vai.json`) wires `Dataset` → `Preprocess` → layers or a `Model Ref` → `Trainer`.
4. A `Model Ref` node stores a project-relative path. Double-clicking it opens the referenced architecture in its own tab.
5. The project home is the default view after opening a project; the flow editor is entered only when a flow is opened.

## Consequences

- Parallel experiment lines no longer collide, and shared architectures have one home.
- Paths in existing `Model Ref` nodes are project-relative, so moving a project folder does not break them.
- Old projects with top-level `models/` and `pipelines/` still open, but are not migrated automatically. They appear as legacy folders in the tree until a migration runs.
- New code must not assume `models/` or `pipelines/` at the project root.

## Amendment (2026-12-08)

The root folder was renamed from `workareas/` to `projetos/`. Opening an older project renames the folder in place and rewrites `workareas/` paths inside its flow documents, so `Model Ref` nodes keep resolving.
