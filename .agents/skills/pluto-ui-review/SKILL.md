---
name: pluto-ui-review
description: Use when auditing or reviewing an existing Pluto frontend screen or UI change for consistency with its design system, usability, accessibility, responsive behavior, or English/Hebrew RTL support.
---

# Review Pluto UI

Use `design/pluto-design-system.md` and `UX-UI-PLAYBOOK.md` as the review authorities. Review the changed surface and its shared dependencies; do not turn a focused review into an unrelated redesign.

Use Atomic Design as a mental model for tracing findings from an atom to a page. Do not treat its levels as folders or as a required sequence. A control that is consistent by itself can still fail inside an organism or template, so inspect repeated uses in page context.

## Review workflow

1. Establish routes and states in scope. For each page, map the template, organisms, molecules, and atoms it uses. Compare sibling routes that share those parts.
2. Inspect rendered UI in context when possible. Check title role and hierarchy, card surfaces and insets, controls and dropdowns, spacing, theme colors, responsive behavior, semantic structure, keyboard/focus, and Hebrew/English RTL.
3. Trace each mismatch to its lowest shared cause. Separate a token/atom mismatch from a molecule composition issue, an organism issue, a template layout issue, or unique page content. Recommend the narrowest shared fix that addresses all consumers.
4. Check that UI edits preserve existing logic, authentication, RBAC, plugin behavior, and backend contracts; flag suspected scope violations instead of silently broadening the review.
5. Report actionable findings, ordered by severity. Include file/line, atomic level, impacted routes, user impact, and concrete recommendation. Separate browser-verified issues from source-only findings. If a state is blocked by auth or environment, state that it was not verified.
6. For wide changes, verify that a decision record exists under `design/decisions/` and that `design/TODO.md` marks only completed work as done.

Read [`references/review-matrix.md`](references/review-matrix.md) for the compact state coverage matrix. Use browser inspection when available; if not, state the limits of source-only review.
