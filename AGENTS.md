# AGENTS.md

Entry point for AI coding agents working on **Visual AI Studio** (Electron + React + TypeScript + React Flow + Python/PyTorch).

## Context Pointers

- **Architecture & module boundaries**: Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) before modifying Electron IPC, graph execution, shape inference, or Python backend scripts.
- **Current status & next milestones**: Read [`docs/ROADMAP.md`](docs/ROADMAP.md) before starting new features or picking up multi-agent tasks.

## Non-Negotiable Invariants

1. **Single source of truth for contracts**: All node data, flow documents, run records, and IPC payloads live in `src/types/pipeline.ts`. Update `electron/preload.ts`, `electron/main.ts`, `src/global.d.ts`, and `backend/train.py` together whenever a node kind or IPC payload changes.
2. **Disk-first project format**: Projects are real folders on disk (`*.model.vai.json`, `*.train.vai.json`, `runs/<runId>/run.json`). Keep project files human-readable JSON and backwards-compatible.
3. **Simulation fallback**: `electron/main.ts` must continue to work cleanly without Python/PyTorch installed by falling back to simulated training/inference.
4. **Electron TypeScript constraint**: `tsconfig.electron.json` compiles `electron/` without `rootDir` so it can import types from `src/types/pipeline.ts`. Keep `electron/` free of runtime imports from `src/` (type-only imports only).

## Verification Gate

Run after every code change and report exact results:

```bash
npm run typecheck && npm run build
```
