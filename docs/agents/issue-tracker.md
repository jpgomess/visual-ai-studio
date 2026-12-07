# Issue tracker: GitHub

Issues and specs for this repository live as GitHub Issues in `jpgomess/visual-ai-studio`. Use the `gh` CLI for every operation. The repository is inferred from `git remote -v`; confirm it with `gh repo view --json nameWithOwner` before the first write of a session.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels --jq '[.[] | {number, title, labels: [.labels[].name]}]'` with the appropriate `--label` and `--state` filters.
- **Comment**: `gh issue comment <number> --body "..."`.
- **Labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`.
- **Close**: post the explanation with `gh issue comment`, then `gh issue close <number>`. On an already closed issue, `gh issue close --comment` drops the comment but still exits 0.

Open issues only in the user's own repository. Never open issues in `mattpocock/skills` (the origin of these skills) unless the user owns it.

## When a skill says "publish to the issue tracker"

Create a GitHub Issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Pull requests as a triage surface

**No.** _(Set to `yes` if this repository treats external PRs as feature requests.)_

If set to `yes`, PRs go through the same labels and states as issues using the `gh pr` equivalents: `gh pr view`, `gh pr diff`, `gh pr comment`, `gh pr edit --add-label`, `gh pr close`. GitHub shares one numbering space between issues and PRs, so resolve a bare `#42` with `gh pr view 42` and fall back to `gh issue view 42`.
