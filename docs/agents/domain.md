# Domain Docs

How engineering agents should consume this repository's domain documentation before exploring code.

## Read these first

- **`GLOSSARY.md`** at the repository root.
- **`docs/adr/`**: read the ADRs that touch the area you are about to change.

If a file does not exist, proceed silently. Do not create domain docs preemptively; they are written when a term or decision is actually settled.

## Structure

Single-context repository:

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-projects-are-disk-first-folders.md
│   └── 0002-work-areas-and-two-flow-kinds.md
└── src/
```

## Use the glossary vocabulary

When your output names a domain concept (a commit title, an issue, a refactor proposal, a test name), use the term as defined in `GLOSSARY.md`. Do not invent synonyms for concepts the glossary already names.

If the concept you need is missing, that is a signal: either you are inventing language the project does not use, or there is a real gap. Note it for a future `/domain-modeling` pass instead of silently adding a second name.

## Flag conflicts with ADRs

If your output contradicts an existing ADR, say so explicitly instead of overriding it in silence:

> _Contradicts ADR-0002 (work areas), but worth reopening because…_
