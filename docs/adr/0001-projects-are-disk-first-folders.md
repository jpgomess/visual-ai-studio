# ADR-0001 — Projects are disk-first folders

- **Status:** accepted
- **Date:** 2026-12-07

## Context

The first prototype kept flows and runs in application state. That made experiments hard to inspect, diff, back up or version, and it tied the user's work to the app's storage. Researchers already think in files (`best.pt`, CSV, images) and expect to find them on disk.

## Decision

1. A project is a real folder. Its identity is `project.vai.json`; flows are `*.model.vai.json` and `*.train.vai.json`; runs live in `runs/<runId>/` with `run.json`, `best.pt` and `last.pt`.
2. Every project file is human-readable JSON with a stable shape. No binary blobs except model checkpoints.
3. `electron/projectStore.ts` owns all filesystem CRUD; the renderer never touches `fs` directly.
4. `openProject` scaffolds missing folders instead of failing, so a partially deleted project still opens.
5. Older layouts are read as-is where possible. Moving `models/` and `pipelines/` into work areas is a separate, explicit migration.

## Consequences

- Experiments can be committed, diffed and archived like code.
- The app must keep JSON formats backwards-compatible; adding a field is fine, renaming one needs a migration.
- Run history is immutable: `run.json` records the graph snapshot and cannot be rewritten by later edits.
- The simulation fallback must produce the same file layout as real training.
