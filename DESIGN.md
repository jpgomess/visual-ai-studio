# Design — Visual AI Studio (SynthGraph)

<!-- impeccable:design-schema 1 -->

SynthGraph is the design system exported from Google Stitch. The product name stays **Visual AI Studio**; SynthGraph is the visual language to implement.

## Canonical references

The Stitch exports in `docs/design/` are the source of truth for tokens, spacing and exemplar screens:

- `docs/design/project_home_jobs_models_datasets/code.html` — project home with Jobs, Models and Datasets.
- `docs/design/job_canvas_squeezenet_fire_block_architecture/code.html` — job canvas with component library, graph and inspector.
- `docs/design/captura_de_tela_*.png/screen.png` — supporting screenshots (each `.png` is a Stitch export folder).
- `docs/design/DESIGN.md` — the exported Stitch specification.

The HTML files use Tailwind and Material Symbols purely as prototypes. The app implements the same look with `src/index.css`, React and `lucide-react`; do not import Tailwind or Material Symbols into the app.

## Visual Theme & Atmosphere

A precision light-mode technical IDE: a crisp white and slate workspace framed by a high-contrast dark command bar, with color-coded computation graphs. The interface is dense but breathable, analytical and unhurried. Structure comes from tonal surfaces and crisp 1px outlines, not from shadows, gradients or glass.

- **Personality:** analytical, structured, reliable, technical.
- **Focus:** the graph and its telemetry lead; chrome recedes.
- **Density:** compact 4 px-based spacing, 12–14 px UI type, mono for numbers.

## Color Palette & Roles

The palette anchors on deep cobalt for primary actions and compute nodes, cool slate-tinted neutrals for surfaces, and terracotta for activation nodes.

| Role                       | Stitch token               | Value     | App variable        |
| -------------------------- | -------------------------- | --------- | ------------------- |
| App background / canvas    | `light-surface`            | `#F9F9FF` | `--bg`              |
| Cards, active canvas       | `surface-container-lowest` | `#FFFFFF` | `--surface`         |
| Sidebars, table headers    | `surface-container-low`    | `#F3F3F9` | `--panel`           |
| Secondary chips and hover  | `surface-container`        | `#EEEDF3` | `--panel-2`         |
| Raised / pressed surfaces  | `surface-container-high`   | `#E8E8EE` | `--panel-3`         |
| Hairlines and card borders | `outline-variant`          | `#C3C6D2` | `--border`          |
| Primary text               | `on-surface`               | `#1A1C20` | `--text`            |
| Secondary text and labels  | `on-surface-variant`       | `#434750` | `--muted`           |
| Primary actions, selection | `light-primary`            | `#00366F` | `--accent`          |
| Accent hover               | `light-primary-container`  | `#1E4D8C` | `--accent-hover`    |
| Command bar background     | `light-inverse-surface`    | `#1A1C20` | `--command-bar`     |
| Command bar text           | `light-inverse-on-surface` | `#F0F0F6` | `--command-text`    |
| Success                    | `success`                  | `#1B6E3A` | `--success`         |
| Warning / running          | `warning`                  | `#8C5000` | `--warning`         |
| Errors, stop, destructive  | `light-error`              | `#BA1A1A` | `--danger`          |
| IO / input-output nodes    | `node-io`                  | `#1A1C20` | `--node-io`         |
| Conv and linear nodes      | `node-conv`                | `#1E4D8C` | `--node-conv`       |
| Activation and merge nodes | `node-activation`          | `#B54937` | `--node-activation` |
| Pooling and loss nodes     | `node-pooling`             | `#2D7A5E` | `--node-pooling`    |

`src/index.css` currently defines `--bg`, `--panel`, `--panel-2`, `--border`, `--text`, `--muted`, `--accent`, `--accent-hover`, `--success`, `--warning` and `--danger`. The redesign keeps those names and adds `--surface`, `--panel-3`, `--command-bar`, `--command-text` and the four `--node-*` tokens.

Tinted status containers:

| Meaning       | Background | Foreground |
| ------------- | ---------- | ---------- |
| Success badge | `#D3F3DC`  | `#0B4622`  |
| Warning badge | `#FFE8CC`  | `#5C3300`  |
| Error badge   | `#FFDAD6`  | `#93000A`  |
| Selected info | `#CFDDFD`  | `#1E2E4A`  |

Semantics:

- Primary cobalt is for primary actions, focus, active area tabs and selection—nothing else.
- Node headers use the node-category colors above; category dots in the component library reuse them.
- Flow kinds stay distinguishable without color alone: Architecture Flows use the `Boxes`/`deployed_code` icon and a label; Training Flows use `GitBranch`/`account_tree`. Pair cobalt and green with those icons.
- Never encode node kind or run status with color alone.

## Typography

| Role                   | Family          | Size / weight  | Notes                        |
| ---------------------- | --------------- | -------------- | ---------------------------- |
| Page and project title | Archivo         | 24 px / 600    | `--font-display`             |
| Section title          | Archivo         | 15 px / 600    | Cards, inspector title       |
| Body and controls      | Lato            | 12–14 px       | `--font-body`                |
| Micro-label            | Lato            | 11 px / 600    | Uppercase, `0.3 px` tracking |
| Metrics and shapes     | Source Code Pro | 11–13 px / 500 | `--font-mono`                |

- Use `font-variant-numeric: tabular-nums` on every epoch, loss, accuracy, parameter count, timestamp and tensor shape.
- Headings and buttons use sentence case. Uppercase is reserved for compact 11 px section labels.
- Do not fall back to Inter; the old dark theme's type stack is retired.

## Component Stylings

- **Command bar:** 48 px tall, `--command-bar` background, `--command-text`, 1 px bottom outline. The project home holds the brand, breadcrumb, cluster/backend badge and account controls. The job canvas holds the Projects back link, flow title, Edit Graph / Training / Evaluation tabs, Validate and Run Training.
- **Buttons:** 4 px radius; primary is cobalt with white text; secondary is `--surface` with a 1 px `--border`; icon buttons are 32 px square. Hover transitions 100 ms ease-out. One primary action per region.
- **Inputs and selects:** 4 px radius, white surface, 1 px outline, 12 px Lato; focus uses a cobalt border. Mono and tabular numerals for numeric fields.
- **Area tabs (Jobs / Models / Datasets):** text with icon and count pill, 2 px underline in cobalt when active, transparent otherwise. Counts use mono pills (`--panel` / `--secondary-container`).
- **Mode tabs (Edit Graph / Training / Evaluation):** live in the dark command bar, 2 px bottom border; active uses the pale inverse primary, inactive uses muted inverse text.
- **Cards:** white surface, 8 px radius, 1 px `--border`, 16 px padding, no heavy shadow. Summary cards put a micro-label and icon on top and a large tabular number below.
- **Tables:** container with 8 px radius and 1 px border; header row on `--panel`; 12 px Lato labels; row dividers `--border`; hover row `--panel`; numeric cells mono/tabular; actions at the row end.
- **Status badges:** 4 px radius, tinted containers above, 11 px Lato; include the stage or epoch where useful (`Em execução (42/100)`).
- **Graph nodes:** 256 px wide (224 px for branch nodes), white surface, 8 px radius, 1 px outline. Header bar uses the node-category color with white label and a mono spec on the right. Body shows a short description in muted Lato and the output shape in mono. Selected node: 2 px cobalt border plus a 2 px `secondary-container` ring.
- **Connectors:** 1.5 px `--outline` lines with a small arrow indicator; SVG paths may branch and merge for Fire blocks.
- **Canvas:** dot grid, `#C3C6D2` dots at 20 px, on `--surface`.
- **Inspector:** 320 px; header with category badge, node name and output shape; **Parameters** as a two-column label/control grid; **Instructions & Documentation** body copy; **Researcher Tip** card on `--surface` with a cobalt label.
- **Modals:** dark scrim, white panel, 8 px radius, header/body split, body scrolls.
- **Empty states:** centered muted text in the affected pane, never a blank screen.

## Layout Principles

- **Project home:** 48 px command bar; 256 px left sidebar for projects (heading + New Project, filter, project cards with job/model/dataset counts, storage footer); flexible main area with a 24 px page margin and 24–32 px section rhythm. Header: project title + backend badge + description + Import ONNX/New Job. Below: Jobs / Models / Datasets tabs. Jobs show three summary cards and a runnable-jobs table; Models show action cards; Datasets show a table with samples, tensor shape, split ratio and size.
- **Job canvas:** 48 px command bar with Projects back link, flow title, Edit Graph / Training / Evaluation tabs, Validate and Run Training. Below: 256 px component library, fluid canvas, 320 px inspector. The canvas adds a 40 px sub-toolbar for undo/redo, auto-arrange, layer/parameter count and zoom.
- **Component library:** search field, then category sections with a 2 px category dot and uppercase label: IO & Data, Convolution & Linear, Activation & Merge, Pooling & Loss. Items are white cards with icon, name and drag affordance.
- **Grid:** strict 4 px base—4, 8, 12, 16, 24, 32.
- Fixed-height panels scroll inside; the page itself never scrolls (`overflow: hidden` on `html, body, #root`).
- Desktop-first: target ≥ 1280 px.

## Depth & Elevation

- Hierarchy is tonal: `--panel` (sidebars, table headers) → `--surface` (cards, canvas, rows), separated by 1 px `--border`.
- Avoid drop shadows. Only floating menus, modals and active selection rings get subtle elevation.
- No glassmorphism, no gradients.

## Shapes

| Token | Value   | Use                                 |
| ----- | ------- | ----------------------------------- |
| `sm`  | 4 px    | Buttons, inputs, badges, node pills |
| base  | 8 px    | Cards, panels, tables, modals       |
| `md`  | 10 px   | Larger floating surfaces            |
| `lg`  | 12 px   | Rare large containers               |
| full  | 9999 px | Status dots and compact count pills |

## Motion & Micro-interaction

- State changes (hover, focus, selection): 100 ms ease-out.
- Surface enter: 200 ms `cubic-bezier(0.2, 0, 0, 1)`; exit: 150 ms `cubic-bezier(0.3, 0, 1, 1)`.
- No decorative looping animations; status indicators update without pulsing.

## Voice & Content Strategy

- **Tone:** concise, technical, direct—written for ML practitioners, without marketing language.
- **Language:** pt-BR UI, sentence case; code and docs keep English domain terms.
- **Terminology:** Projeto, Job, Modelo, Dataset, Canvas do Job.
- **Actions:** verb-first (`Novo Job`, `Abrir Canvas`, `Importar Modelo`, `Enviar Dataset`, `Executar Treino`, `Validar`).
- **Numbers:** always tabular; format epochs, loss, accuracy, parameter counts (`21,8M`) and dataset sizes (`50.000 amostras`) consistently.

## Accessibility

- WCAG 2.1 AA baseline. Cobalt on white, `--text` on `--surface` and white on `--command-bar` must meet contrast.
- Every interactive control needs a visible focus state (2 px cobalt outline, offset 2 px) and a keyboard path.
- Color never carries meaning alone; pair it with an icon and text.
- Interactive targets are at least 32 px, 44 px on touch.
- No screen may have `document.scrollWidth > innerWidth`.

## Responsive Behavior

- Desktop-first at ≥ 1280 px.
- Below 1100 px, collapse the inspector into an overlay drawer and keep the canvas usable.
- Below 800 px, the component library and project sidebar become drawers and tabs scroll horizontally.
- Keep the graph readable by fitting the viewport; never leave nodes clipped by a fixed zoom floor above the available width.

## Do's and Don'ts

- Do use cobalt only for interaction, selection and primary actions.
- Do keep shapes, metrics, logs and tensor dimensions in Source Code Pro with tabular numerals.
- Do express hierarchy with tonal surfaces and 1 px outlines.
- Do show simulation and running states explicitly with the amber warning token.
- Don't reintroduce the old dark studio theme, Inter, gradients, glass or heavy shadows.
- Don't encode node category, flow kind or run status with color alone.
- Don't change the contract in `src/types/pipeline.ts` while restyling.

## Agent Prompt Guide

When implementing the redesign:

1. Update tokens and shared classes in `src/index.css` first; prefer extending that file over inline styles.
2. Keep the existing component boundaries (`ProjectHome`, `FlowEditor`, `NodeInspector`, `PipelineNode`, `TrainingPanel`) and reuse their data contracts.
3. Replace the dark palette and Inter stack with the tokens above; map old `--bg`, `--panel`, `--panel-2`, `--border`, `--text`, `--muted` names to the new values.
4. Compare the result against the two Stitch HTML files at the same viewport before calling it done.
5. After changes run `npm run format:check && npm run lint && npm run typecheck && npm run build`.
