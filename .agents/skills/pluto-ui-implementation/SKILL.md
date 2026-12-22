---
name: pluto-ui-implementation
description: Use when creating, refactoring, or styling a Pluto frontend surface, component, theme, or shared UI primitive. Follow Pluto's design system and preserve its Backstage, bilingual, accessibility, and product boundaries.
---

# Implement Pluto UI

Treat the repository's `design/pluto-design-system.md` as the authority for visual decisions. Read the relevant section before changing UI. If a requested change conflicts with it, explain the conflict and ask the product manager which rule should change; the playbook permits exceptions after that decision.

Use Atomic Design as the shared mental model for reviewing parts and whole. It does not require a folder restructure or a bottom-up sequence. Before editing, name the affected level(s): atoms, molecules, organisms, templates, and pages. Reuse an existing shared primitive when semantics match; do not add a second primitive or a route override to hide a shared mismatch.

## Workflow

1. Inspect the actual rendered target when available, then inventory its page template, organisms, molecules, and atoms. Check sibling routes that share those components. Identify the installed Backstage/RHDH version before choosing APIs.
2. Read the relevant design-system section and token map. Reuse Pluto components and semantic tokens. Keep Mona Sans VF and Heebo. Preserve palette choices, theme switching, easter eggs, and RTL behavior.
3. Fix the mismatch at its lowest shared level with matching semantics, then check the higher-level composition. Keep route-specific treatment only when the semantic role differs.
4. Keep changes within UI/UX scope. Preserve logic, APIs, authentication, RBAC, data contracts, and plugin behavior. Do not edit vendor source.
5. Implement responsively with semantic HTML, keyboard access, visible focus, accessible names, logical CSS properties, and mixed Hebrew/English handling.
6. For a wide UI change, create or update a decision record with affected atomic levels and routes, before/after evidence, and open follow-up work. Update `design/TODO.md` only for completed items.
7. Review real rendered pages in Hebrew and English, light and dark, narrow and wide where available. Inspect shared components in more than one context. Report every state you could not inspect; source-only review is not visual verification.

Read [`references/pluto-token-map.md`](references/pluto-token-map.md) when changing shared typography, spacing, or Backstage theme integration. Keep detailed design values in the design-system specification rather than duplicating them here.
