# Pluto UX/UI working playbook

This agreement guides product and design work on Pluto. The product manager and designer sets the priorities and acceptance criteria with the team.

## Working agreement

- Keep changes to presentation and interaction design. Work on hierarchy, copy, layouts, navigation presentation, component styling, and feedback that displays existing information.
- Preserve business logic, APIs, data contracts, authentication, RBAC, routes, form validation and submission, and request and approval rules. Keep user actions and system states accurate.
- Reuse Pluto components and tokens. Confirm the project's Backstage version in [backstage/backstage.json](backstage/backstage.json) and check the target RHDH version if the change targets Developer Hub. Use supported theme and extension APIs and keep vendor code intact. Follow [AGENTS.md](AGENTS.md) for the frontend design and review skills.
- Keep Pluto's game character where it helps orient people or celebrate real progress. Preserve the potion picker, saved theme choices, and easter eggs. Keep action labels, approvals, destructive confirmations, and workflow states clear.
- Document every wide UI change alongside its implementation. A change is wide when it affects the shell or navigation, shared components or design tokens, multiple screens, or a substantial part of a core journey.

If a change would go beyond the agreement, flag the specific rule, explain why an exception would help, and describe its impact. The product manager and designer decides whether to make an exception or revise the agreement. Continue with work that fits the agreement while the decision is open.

## Design system and review references

| Reference | How to use it |
| --- | --- |
| **Component and token map** | Use [shared components](backstage/plugins/platform-ui/src/components.tsx) and [styles and tokens](backstage/plugins/platform-ui/src/styles.ts) as the implementation source. Point authors to the [Backstage theme](backstage/plugins/platform-ui/src/theme.tsx), [mode palettes](backstage/plugins/platform-ui/src/brands.ts), [status colors](backstage/plugins/platform-ui/src/statusTokens.ts), and [translations](backstage/plugins/platform-ui/src/language.tsx). Map the selected patterns to the same names in any design library the team uses. |
| **A small set of reference examples** | Keep one real page that shows the selected patterns in use. Capture the states that are easy to miss in a demo, such as loading, empty, error, disabled, and success where applicable. Include a narrow viewport, Hebrew RTL, and paired light and dark examples. The [Pluto style exploration](design/pluto-style-guide/index.html), if included in the checkout, is a starting point for visual decisions. Use the running app to verify production patterns. |
| **Repeatable local review** | Use the [local setup in the README](README.md#run-the-dev-stack-locally) and existing dev fixtures. Record the relevant routes, test accounts by role, and review steps. Keep screenshots and test data free of real user or infrastructure details. Reuse the existing test setup for checks that can catch a real regression. |
| **Decision history** | Keep wide decision records in `design/decisions/`, link them from the PR, and update existing product docs where instructions for users change. |

### Wide-change record

Use a short Markdown file in `design/decisions/`. Link it in the PR and update it if the implementation shifts during review.

```markdown
# <Decision title>

## User problem
Who is affected, which task is difficult, and what we observed.

## Decision and scope
What changes, which routes or shared patterns it affects, and why we chose it.

## Behavior contract
The existing actions, role visibility, request states, and navigation destinations we verified.

## Before and after
Evidence from the running app. Include relevant states, viewports, themes, and languages.

## Validation and ownership
Checks run, known gaps, related PR, and team owner.
```

## Review before merge

- Walk the modified task from its normal entry point, using the relevant roles and states. Confirm that permissions, submissions, status meanings, and consequential actions behave as before.
- Check light and dark mode, plus another existing potion when the edit touches shared styling. Check desktop and narrow layouts, and English and Hebrew RTL where the surface supports both.
- Review keyboard navigation, visible focus, contrast, text wrapping, and reduced motion if animation changes. Check loading, empty, and error states where the edit can affect them.
- Attach before-and-after screenshots or a short recording to the PR. Link the decision record for wide changes and list any verification gaps.
- Run focused tests and `yarn tsc` from `backstage/` before review. Run `yarn backstage-cli config:check --strict` if frontend config changed. The [checks workflow](.github/workflows/checks.yml) runs type checks, config validation, lint, tests, and the build.

## Pull requests

Publish agreed work through feature branches and PRs to `main`. Use one branch and one PR per reviewable outcome. Keep a shared component change and its first use together if neither is useful on its own. Separate unrelated cleanup and later screen conversions. Start from a clean checkout of current `origin/main`. If the existing checkout has unfinished work, use a separate worktree or finish the existing branch first.

1. Confirm that the connected account can push a feature branch. Run `gh repo view Platform-Infra-Org/pluto --json viewerPermission`. If access is read-only, use an approved fork or have a teammate with write access publish the branch.
2. Use a branch name that says what the user can do more easily. Stage only the intended files and review the staged diff. Include the wide-change record in the same PR when applicable.
3. Push the feature branch and open a draft PR against `main`. Use a Conventional Commit title such as `fix(ui): make request statuses easier to scan` or `docs: add the UX/UI working playbook`. Pluto's CI checks the PR title.
4. Put the user problem, screenshots, review steps, and scope of the change at the top of the PR. Ask one frontend maintainer for implementation review and get product/design feedback while the work is still easy to adjust.
5. Keep follow-ups on the same branch. Before merging, check the CI results and follow the team's merge process. The [release workflow](.github/workflows/release-pr.yml) builds PR artifacts and can publish a release after a qualifying merge into `main`. Coordinate merge timing with the maintainer.

Example for a request-status UI change, run from the repo root. The PR description can be added in GitHub after the push.

```bash
git fetch origin
git switch -c ui/request-status origin/main

# Make and verify the intended UI change.
git add -p -- backstage/plugins/platform-requests/src/components/RequestsPage.tsx
git diff --cached --check
git diff --cached --stat
git commit -m "fix(ui): make request statuses easier to scan"
git push -u origin HEAD
```

The author or maintainer publishes the branch. Any push or PR creation by an assistant requires explicit authorization.
