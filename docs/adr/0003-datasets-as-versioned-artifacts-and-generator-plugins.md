# ADR-0003 — Datasets as versioned artifacts, generators as plugins

- **Status:** accepted
- **Date:** 2026-12-17

## Context

The original plan used a geophysics notebook (3D seismic fault segmentation with synthetic volumes generated in NumPy/CuPy, trained with Keras) as the template for the app. That notebook is a valuable stress case — large 3D data, a custom generator, paired volume/mask segmentation — but a poor mold: designing the core around it would couple a general-purpose tool to one domain, and its dataset-creation pipeline is geophysics-specific.

At the same time, an end-to-end audit (2026-12-17, see `docs/ROADMAP.md`) showed the app cannot yet import a dataset, process it, build a model and train: the canvas connects visually, but the training path is broken in the Electron layer and untested. In the current contract a dataset is not a first-class object — it is fields on a `Dataset` node inside a Training Flow (`filePath`, `sourceType`, split), with no schema, version, fingerprint, preview or statistics. A run snapshot copies those fields but points at a mutable external file, so runs are not reproducible against the exact data they trained on.

## Decision

1. **A dataset is a versioned artifact with an explicit schema.** Each dataset declares: sample shape and dtype, axis semantics, target specification (task type, classes), splits, statistics, and provenance (origin + parameters + seed). It lives on disk as human-readable JSON manifest plus its data, under the work area's `datasets/` folder (ADR-0002), e.g. `projetos/<área>/datasets/<nome>.dataset.vai.json` referencing its data files.
2. **Three origins, one artifact type.** Every dataset is exactly one of:
   - **Import** — bring in existing data (CSV, image folders, arrays, domain formats such as SEG-Y). This is the common case and gets the most polish.
   - **Derive** — a high-level transformation pipeline (cleaning, normalization, split, augmentation) applied to another dataset, producing a _new_ versioned dataset. Blocks are domain-level operations, never raw array manipulation.
   - **Generate** — a parameterized generator produces the data (the existing random `synthetic` source is the trivial built-in case).
3. **Jobs reference a dataset version, not a path.** A Training Flow and every run it produces record `dataset + version + fingerprint` (of manifest and data), mirroring how runs already snapshot the flow graph (ADR-0002). Shape inference reads the dataset schema instead of a hand-typed input shape.
4. **Generators are plugins with a manifest, not core features and not canvas nodes.** A generator declares its parameters (name, type, bounds, default) and the schema of what it produces; the app renders the parameter form and preview from that manifest. NumPy is never exposed as visual nodes — that would be programming with more clicks. A custom-Python code node is explicitly deferred until the plugin system is proven.
5. **Materialization is hybrid.** The manifest (parameters + seed + generator version) is always stored. Small datasets are materialized on disk for inspection and debugging; large ones (e.g. 3D volumes) are regenerated on the fly from manifest + seed during training instead of duplicating gigabytes.
6. **The seismic notebook is parked as a future stress case.** `notebooks/fault-segmentation-2d-seismic/Fault_Detection.ipynb` (actually 3D) is reference material, not a milestone. When the generic pieces exist, it returns as: seismic generator as the first external plugin, paired volumes as an imported/generated dataset, and 3D segmentation nodes in PyTorch. No TensorFlow/Keras dependency enters the core.

## Consequences

- Dataset handling becomes a contract change: `src/types/pipeline.ts`, `electron/preload.ts`, `electron/main.ts`, `src/global.d.ts` and `backend/train.py` change together, and the current node-embedded `DatasetNodeData` is migrated to reference a dataset artifact by ID/version.
- Preview, validation and statistics (already Milestone 1 in the roadmap) become possible because the schema exists; the Datasets area lists real artifacts, not flow decorations.
- The app stays domain-agnostic: geophysics enters as one plugin among future others, and the core gains no SEG-Y/CuPy/bruges dependencies.
- Deriving and generating datasets never rewrite their source: every transformation is a new version, so a run's `dataset@version` keeps meaning the same thing forever.
- The fault-segmentation work is deliberately last: it arrives after CSV classification, image classification and 2D segmentation have triangulated the same abstractions, so the design is proven on simple cases before the hard one.

## Amendment notes

- Implementation order: (0) repair the currently broken end-to-end training slice, (1) dataset schema/manifest as implemented above, (2) derive, (3) generator plugins, (4) 2D segmentation triangulation, (5) 3D seismic stress case. See `docs/ROADMAP.md`.
