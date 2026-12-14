---
name: "SynthGraph"
description: "A precision light-mode visual deep learning IDE for AI researchers to build, train, and validate neural networks without code."
---

## Overview

SynthGraph is a visual programming studio for AI researchers and machine learning engineers. Inspired by classic scientific and neural network IDEs, it pairs a crisp light-mode workspace with a high-contrast dark command bar and color-coded computation graphs. The interface prioritizes scannability, dense yet breathable technical telemetry, and tactile node-based clarity over decorative flair.

- **Brand Personality:** Analytical, structured, reliable, and unhurried.
- **Target Audience:** AI researchers, deep learning engineers, and academic ML teams prototyping architectures and running training jobs.
- **Design Style:** High-precision **Technical IDE / Corporate Modern** with crisp 1px structural borders, tonal surface elevation, and semantic node-category color coding.

## Colors

The palette anchors on a deep cobalt primary (`#00366F` / `#1E4D8C`) derived from classic neural network convolution nodes, paired with cool slate-tinted neutral surfaces (`#F9F9FF` to `#E2E2E8`) and a terracotta-amber tertiary accent (`#572A00` / `#793D00`) for activation layers and highlights.

- **Primary & Primary Container:** Drives active navigation tabs, primary action buttons, selected project indicators, and convolution/compute node accents.
- **Surface Hierarchy:** Pure white (`surface-container-lowest`) for the active workspace and cards, stepping through cool slate grays (`surface-container-low`, `surface-container`) for sidebars and inspector panels.
- **Semantic & Layer Status:** Mode-agnostic status and node-type colors (`success`, `warning`, `node-conv`, `node-activation`, `node-pooling`, `node-io`) carry meaning only—never used decoratively.

```yaml
colors:
  success: "#1B6E3A"
  on-success: "#FFFFFF"
  success-container: "#D3F3DC"
  on-success-container: "#0B4622"
  warning: "#8C5000"
  on-warning: "#FFFFFF"
  warning-container: "#FFE8CC"
  on-warning-container: "#5C3300"
  node-conv: "#1E4D8C"
  node-activation: "#B54937"
  node-pooling: "#2D7A5E"
  node-io: "#1A1C20"
  light:
    primary: "#00366F"
    on-primary: "#FFFFFF"
    primary-container: "#1E4D8C"
    on-primary-container: "#FFFFFF"
    secondary: "#515F79"
    on-secondary: "#FFFFFF"
    secondary-container: "#CFDDFD"
    on-secondary-container: "#1E2E4A"
    tertiary: "#572A00"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#793D00"
    on-tertiary-container: "#FFE8D6"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F9F9FF"
    on-background: "#1A1C20"
    surface: "#F9F9FF"
    surface-dim: "#D9D9DF"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F3F3F9"
    surface-container: "#EEEDF3"
    surface-container-high: "#E8E8EE"
    surface-container-highest: "#E2E2E8"
    on-surface: "#1A1C20"
    surface-variant: "#DFE2EE"
    on-surface-variant: "#434750"
    outline: "#737781"
    outline-variant: "#C3C6D2"
    inverse-surface: "#1A1C20"
    inverse-on-surface: "#F0F0F6"
    inverse-primary: "#A9C7FF"
  dark:
    primary: "#A9C7FF"
    on-primary: "#003063"
    primary-container: "#1E4D8C"
    on-primary-container: "#D6E3FF"
    secondary: "#B8C7E6"
    on-secondary: "#223149"
    secondary-container: "#394761"
    on-secondary-container: "#D6E3FF"
    tertiary: "#FFB781"
    on-tertiary: "#4E2500"
    tertiary-container: "#793D00"
    on-tertiary-container: "#FFDCC5"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#111318"
    on-background: "#E2E2E8"
    surface: "#111318"
    surface-dim: "#111318"
    surface-bright: "#37393E"
    surface-container-lowest: "#0C0E12"
    surface-container-low: "#1A1C20"
    surface-container: "#1E2024"
    surface-container-high: "#282A2E"
    surface-container-highest: "#333539"
    on-surface: "#E2E2E8"
    surface-variant: "#434750"
    on-surface-variant: "#C3C6D2"
    outline: "#8D919B"
    outline-variant: "#434750"
    inverse-surface: "#E2E2E8"
    inverse-on-surface: "#2F3035"
    inverse-primary: "#335E9E"
```

## Typography

SynthGraph pairs **Archivo** for crisp geometric headings and section titles, **Lato** for clean, highly legible UI labels and body copy, and **Source Code Pro** for tensor shapes, parameter counts, epoch metrics, and dataset dimensions. All numeric metrics, timestamps, and tensor dimensions use `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Archivo"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Archivo"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Archivo"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Archivo"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Archivo"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "Lato"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Lato"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Lato"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Lato"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop-first IDE layout (`1280px+`) built on a fixed-height top command bar (`48px`), a persistent left project sidebar (`260px`), and a fluid main workspace (`1fr`) with structured 12-column or multi-column card/table grids. A strict `4px` base grid (`4px`, `8px`, `12px`, `16px`, `24px`, `32px`) governs all padding and gaps.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **Tonal Layers + Low-Contrast Outlines**. Surfaces step cleanly from `surface-container-low` (sidebars, table headers) to `surface-container-lowest` (cards, active canvas, data rows), separated by crisp `1px` `outline-variant` borders. Heavy drop shadows are avoided; only floating menus or active selection rings use subtle elevation.

## Shapes

Technical, disciplined corner radii: compact `4px` (`sm`) for buttons, inputs, badges, and node pills; `8px` (`DEFAULT`) for cards, panels, and table containers; `9999px` (`full`) reserved for status dots and compact pill tags.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 10px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Fast, deterministic transitions (`100ms` for hover/focus state changes, `200ms` for drawer/tab switches) using `ease-out`. No decorative looping animations; status indicators update cleanly without pulsing.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Concise, technical, direct—written for ML practitioners without marketing fluff.
- **Capitalisation:** Sentence case for headings, buttons, and descriptions; uppercase only for compact `11px` micro-labels if needed.
- **Terminology:** Use *Project*, *Job* (runnable visual graph process), *Model* (trained or imported architecture/weights), and *Dataset* (split-ready data source).
- **Action Labels:** Verb-first (`New Job`, `Open Canvas`, `Import Model`, `Upload Dataset`, `Run Validation`).
- **Numbers:** Always `tabular-nums` for epochs, loss, accuracy, parameter counts (`21.8M`), and dataset sizes (`50,000 samples`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
