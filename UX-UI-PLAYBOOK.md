# Pluto UX/UI working agreement

This agreement is for product and design work on Pluto's existing platform. It guides UI/UX decisions and collaboration with engineering; it is not a delivery schedule.

## Scope

- Work in this agreement covers user experience and interface design: hierarchy, content presentation, interaction clarity, accessibility, responsive behavior, bilingual Hebrew/English support, and visual consistency.
- Preserve application logic, backend behavior, authentication, RBAC, API contracts, data models, and existing user-facing flows unless the product manager explicitly decides that an exception is needed.
- A UI improvement may require a small frontend implementation change. If the needed solution crosses into product logic or backend scope, explain the boundary and propose the smallest option for the product manager to decide.
- Do not push or publish repository changes unless the product manager explicitly asks. When publishing is requested, use a reviewable pull request.

## Product and design decisions

- The product manager and designer owns product intent, user priority, terminology, and approval of UX exceptions.
- Engineering owns implementation detail within the agreed intent and established technical boundaries.
- Resolve routine visual choices with the design system. Ask when a choice changes user meaning, hierarchy, a shared pattern, or an established product rule.
- A rule exception is discussable, not an automatic blocker. Describe the current rule, the proposed exception, the impacted screens, and the reason; wait for the product manager's decision before making the exception pervasive.
- Keep UI copy short, concrete, and consistent with the bilingual glossary. Hebrew uses the agreed voice and RTL rules. Preserve raw backend state values when the bilingual decision says they are records.

## Atomic design as the shared review lens

Use the levels in [the Pluto Design System](design/pluto-design-system.md):

1. **Atoms:** tokens and single controls.
2. **Molecules:** small controls that work together.
3. **Organisms:** reusable sections such as page headers, card groups, navigation, and tables.
4. **Templates:** responsive page structures.
5. **Pages:** real route content and states.

Atomic Design is a lens, not a required folder structure or a linear sequence. Review an element both in isolation and in context. A page-level finding may expose a shared atom problem; fix the shared source where semantics match. Reuse Backstage and Pluto components rather than making a parallel design system.

## Documentation agreement

- Record every wide UI change in `design/decisions/` before treating it as a new shared rule. Include the problem, affected atomic levels and routes, the chosen direction, evidence, and remaining follow-up work.
- Keep `design/pluto-design-system.md` as the visual source of truth. Keep bilingual content rules in `design/decisions/bilingual-he-en.md`.
- Update `design/TODO.md` only when an item is actually complete. Do not mark a visual task complete based only on source edits when the rendered surface was not reviewed.
- Keep the repository skills in `.agents/skills/` aligned with the source documents. The skills describe how to apply and review the rules; they do not create competing rules.

## Review before accepting a UI change

- Compare the changed page with other pages that use the same atom, molecule, or organism.
- Review the real rendered experience in Hebrew and English, light and dark, and wide and narrow layouts when those states are available.
- Check typography hierarchy, aligned card surfaces, dropdowns and menus, control states, responsive wrapping, keyboard/focus behavior, accessible labels, and page landmarks.
- Inspect loading, empty, error, and disabled states when the change reaches them. A loading screen is not evidence that the page behind authentication has been reviewed.
- Record any environment or access limitation as an unverified item. Do not claim the app is visually consistent without inspecting the relevant rendered surfaces.
- Keep changes within UI scope and preserve the app's authentication, RBAC, backend contracts, and flow behavior.
