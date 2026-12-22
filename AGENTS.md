# Pluto — Frontend Instructions

## Framework

Red Hat Developer Hub / Backstage.
React + TypeScript.

## Design

- Use `.agents/skills/pluto-ui-implementation/SKILL.md` for UI implementation and refactors.
- Use `.agents/skills/pluto-ui-review/SKILL.md` for UI reviews.
- Use Atomic Design as a review lens from tokens and controls through repeated sections, page layouts, and real routes; it does not require a directory migration.
- `design/pluto-design-system.md` is the visual source of truth; `UX-UI-PLAYBOOK.md` defines scope, exceptions, and review expectations.
- Maintain an enterprise-grade design system.
- Support responsive layouts and accessibility.
- Reuse existing UI components.

## Backstage rules

- Detect RHDH version before customization.
- Prefer supported theme and extension APIs.
- Do not modify vendor source files.
- Preserve authentication and RBAC.
- Preserve existing plugins and backend contracts.

## Workflow

1. Inspect existing code.
2. Propose changes.
3. Implement incrementally.
4. Validate changes.
5. Report results.
