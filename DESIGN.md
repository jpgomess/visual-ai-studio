# Design — Visual AI Studio

<!-- impeccable:design-schema 1 -->

## Visual Theme & Atmosphere

A calm, technical "research studio" at night: deep blue-black surfaces, one blue accent that means interaction, green for success, amber for simulation/warning and red for destructive actions. Dense but legible; the graph and its data lead, chrome recedes. No gradients except the hub backdrop and no decorative glass.

## Color Palette & Roles

| Token            | Value     | Role                               |
| ---------------- | --------- | ---------------------------------- |
| `--bg`           | `#0b0f17` | App background, canvas surround    |
| `--panel`        | `#121826` | Header, sidebars, node surface     |
| `--panel-2`      | `#192132` | Secondary surfaces, chips, inputs  |
| `--border`       | `#263147` | Hairlines and card borders         |
| `--text`         | `#e2e8f0` | Primary text                       |
| `--muted`        | `#94a3b8` | Secondary text, labels             |
| `--accent`       | `#3b82f6` | Primary actions, selection, focus  |
| `--accent-hover` | `#2563eb` | Accent hover                       |
| `--success`      | `#10b981` | Completed runs, PyTorch active     |
| `--danger`       | `#ef4444` | Errors, stop, destructive          |
| `--warning`      | `#f59e0b` | Simulation mode, mismatch warnings |

Flow-kind semantics: blue `Boxes` for Architecture Flows, green `GitBranch` for Training Flows. Never rely on color alone; pair it with an icon and a label.

## Typography Rules

- Sans: `Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
- Mono: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` for shapes, logs and code.
- Titles: 13–14 px, semibold. Section labels: 11 px, uppercase, `0.08em` tracking, muted.
- Body and controls: 11–12 px. Keep the dense studio scale.
- Tensor shapes use the mono stack; never proportional digits.

## Component Stylings

- **Buttons**: `.btn` (panel-2 surface, 7 px radius, 12 px), `.btn-primary` (blue), `.btn-danger`, `.btn-success` (tinted destructive/success). One primary action per region.
- **Nodes**: `.pipeline-node` on `--panel`, 1.5 px border, 10 px radius, deep shadow. Selected uses accent border plus ring; error uses danger border. Header colored by node kind; body shows parameters and the shape badge.
- **Shape badge**: mono, blue-tinted, `width: fit-content`. Errors render as `.shape-error` text below it.
- **Sidebars**: `--panel`, 1 px border, scroll inside their own column.
- **Tabs**: flat until active, then panel surface with a matching bottom border.
- **Modals**: `.modal-backdrop` scrim, `.modal-panel` 14 px radius, header/body split, body scrolls.
- **Empty states**: centered muted text on the canvas, never a blank screen.

## Layout Principles

- Studio shell: 50 px top bar, 36 px tab bar, then a 3-column workspace (250 px tree, flexible canvas, 350 px inspector).
- Project home: 50 px top bar, then 260 px sidebar and a flexible main area with Miller columns.
- Fixed-height panels scroll inside; the page itself never scrolls (`overflow: hidden` on `html, body, #root`).
- Keep 6–12 px gaps; density over airiness.

## Depth & Elevation

- Cards and nodes: soft dark shadow (`0 8px 20px rgba(0,0,0,.35)`).
- Hub card: one large shadow (`0 24px 60px rgba(0,0,0,.45)`).
- Selected node: 2 px accent ring, no extra blur.
- No glassmorphism; the only blur allowance is a sticky header if one is added.

## Do's and Don'ts

- Do use the accent only for interaction, selection and primary actions.
- Do keep shapes, metrics and logs in the mono stack.
- Do show simulation state explicitly with the amber warning token.
- Don't introduce a second accent color or purple-blue gradients.
- Don't encode node kind or run status with color alone.
- Don't change the contract in `src/types/pipeline.ts` while restyling.

## Responsive Behavior

- Desktop-first: the 3-column studio is the target at ≥ 1100 px.
- Below 1100 px, collapse the inspector to an overlay drawer; keep the canvas usable.
- Below 800 px, the tree becomes a drawer and the tab bar scrolls horizontally.
- Every interactive target is at least 32 px, 44 px on touch. No screen may have `document.scrollWidth > innerWidth`.

## Agent Prompt Guide

When editing UI, preserve the tokens and class names above; prefer extending `src/index.css` over inline styles. Keep the studio dark theme and the blue/green flow-kind distinction. After changes run `npm run format:check && npm run lint && npm run typecheck && npm run build`.
