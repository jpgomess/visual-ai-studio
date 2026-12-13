# AGENTS.md

Entry point for AI coding agents working on **Visual AI Studio** (Electron + React + TypeScript + React Flow + Python/PyTorch).

## Context Pointers

- **Architecture & module boundaries**: Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) before modifying Electron IPC, graph execution, shape inference, or Python backend scripts.
- **Current status & next milestones**: Read [`docs/ROADMAP.md`](docs/ROADMAP.md) and [`BACKLOG.md`](BACKLOG.md) before starting new features or picking up multi-agent tasks.
- **Product intent and scope**: Read [`PRODUCT.md`](PRODUCT.md).
- **Visual language**: Read [`DESIGN.md`](DESIGN.md) before changing UI; the Stitch exports in [`docs/design/`](docs/design/) are the source of truth.
- **Domain vocabulary**: Read [`GLOSSARY.md`](GLOSSARY.md) before naming nodes, flows, runs, folders, or files.
- **Past decisions**: Read the relevant records in [`docs/adr/`](docs/adr/).

## Non-Negotiable Invariants

1. **Single source of truth for contracts**: All node data, flow documents, run records, and IPC payloads live in `src/types/pipeline.ts`. Update `electron/preload.ts`, `electron/main.ts`, `src/global.d.ts`, and `backend/train.py` together whenever a node kind or IPC payload changes.
2. **Disk-first project format**: Projects are real folders on disk (`*.model.vai.json`, `*.train.vai.json`, `runs/<runId>/run.json`). Keep project files human-readable JSON and backwards-compatible.
3. **Simulation fallback**: `electron/main.ts` must continue to work cleanly without Python/PyTorch installed by falling back to simulated training/inference.
4. **Electron TypeScript constraint**: `tsconfig.electron.json` compiles `electron/` without `rootDir` so it can import types from `src/types/pipeline.ts`. Keep `electron/` free of runtime imports from `src/` (type-only imports only).

## Git Workflow (mandatory)

- Never develop directly on `main`. Run `git branch --show-current` before touching files; if you are on `main`, create a `feat/<short-name>` or `fix/<short-name>` branch first.
- Use Conventional Commits: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`.
- Commit in small steps: one commit per working, verifiable change.
- Never `push`, `merge`, `rebase`, or `git reset --hard` without an explicit request from the user.
- Keep the working tree clean before switching branches. Never commit generated output (`dist/`, `dist-electron/`, `docs/references/`).
- `main` only moves forward by merging a completed branch and pushing it when the user asks.

## Quality Gate

Run after every code change and report the exact results:

```bash
npm run format:check && npm run lint && npm run typecheck && npm run build
```

## Issue Tracker

Work items and specs live as GitHub Issues in `jpgomess/visual-ai-studio`, operated with the `gh` CLI. See [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md).

## Domain Docs

Single context: [`GLOSSARY.md`](GLOSSARY.md) at the root and ADRs in [`docs/adr/`](docs/adr/). See [`docs/agents/domain.md`](docs/agents/domain.md).
