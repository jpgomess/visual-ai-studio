# Product — Visual AI Studio

<!-- impeccable:product-schema 1 -->

## Platform

desktop (Electron), with a Python/PyTorch local backend

## Users

Primary user: an AI researcher or advanced practitioner who wants to design, train and inspect neural networks without hand-writing a training script. They are comfortable with concepts such as layers, tensor shapes, epochs and checkpoints, but not necessarily with PyTorch boilerplate.

## Product Purpose

Visual AI Studio is a no-code visual workspace for creating PyTorch models as graphs, training them, comparing runs and exporting the result. Success means a researcher can go from an idea to a trained checkpoint and readable metrics without leaving the app, while still owning the generated PyTorch code.

## Positioning

Readable experiment flow: the differentiator is the live graph with tensor-shape feedback and immutable run history, not a drag-and-drop toy. It competes with notebook scripts on clarity and reproducibility, not on raw feature breadth.

## Operating Context

Desktop app, pt-BR UI, projects on the local filesystem. A project opens on its home, which groups **Jobs**, **Modelos** and **Datasets**; opening a job enters its canvas. Workflows: build an Architecture Flow, build a Training Flow that references it, train (real PyTorch or simulation), compare runs, run inference, export `.py` and checkpoints.

## Capabilities and Constraints

- Electron + Vite + React 19 + TypeScript strict
- React Flow graph canvas with live shape inference
- Python 3.10+ / PyTorch optional; simulation fallback is mandatory
- Projects are human-readable JSON folders; no database
- PyTorch code is generated from the graph (`src/utils/pytorchCodegen.ts`)
- Current scope excludes cloud sync, multi-user collaboration, hosted training and dataset labeling
- Dataset strategy (ADR-0003): datasets are versioned artifacts with explicit schema; they can be imported, derived through high-level transformations, or produced by generator plugins. Domain generators (e.g. synthetic seismic volumes) live outside the core.
- Verified status (2026-12-17): the "train (real PyTorch or simulation)" workflow above does **not** yet run end to end — see `docs/ROADMAP.md` "Verified state". The canvas and project shell work; the training path is Milestone 0 repair work.

## Brand Commitments

No external brand assets. Tone: technical, direct, calm, in pt-BR. The visual identity is the light **SynthGraph** technical IDE language documented in `DESIGN.md`, taken from the Stitch exports in `docs/design/`.

## Evidence on Hand

- `README.md`, `docs/ARCHITECTURE.md` and `docs/ROADMAP.md`
- `src/types/pipeline.ts` is the contract source of truth
- `backend/train.py` and `backend/infer.py` are the reference backend
- ADRs in `docs/adr/`

## Product Principles

- **The graph tells the truth**: shapes and warnings update while you edit, not only on run.
- **Reproducibility by default**: runs keep an immutable snapshot of the graph that produced them.
- **Own your output**: generated PyTorch code and checkpoints are portable and readable.
- **Graceful degradation**: the app still works without Python, clearly labelled as simulation.
- **Fewer, clearer nodes**: prefer a small set of well-explained blocks over a large palette.

## Accessibility & Inclusion

WCAG 2.1 AA is the baseline. Every interactive control needs a keyboard path and a visible focus state; node state must not rely on color alone. pt-BR is the UI language.
