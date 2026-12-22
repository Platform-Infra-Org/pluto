# Pluto UI token and integration map

Read `design/pluto-design-system.md` first for the normative values and visual intent. This file locates the implementation points; it does not redefine token values.

## Atomic trace

Use Atomic Design to connect these source files without requiring a new directory structure. Tokens and primitive controls are atoms; shared field/control combinations are molecules; page headers, cards, navigation, and reusable data sections are organisms; route layouts are templates; populated routes and states are pages. Start from the mismatch in context, fix the lowest shared source whose semantics match, then check its consumers.

| Concern | Source of truth / integration point | Use |
| --- | --- | --- |
| Shared CSS tokens and authored UI styles | `backstage/plugins/platform-ui/src/styles.ts` | Define shared CSS custom properties once; consume them in `.sc-*` and supported MUI/Backstage selectors. |
| Backstage/MUI typography and component theme | `backstage/plugins/platform-ui/src/theme.tsx` | Use the existing `createUnifiedTheme` and theme override APIs. Keep type roles consistent with CSS tokens. |
| Shared Pluto React controls | `backstage/plugins/platform-ui/src/components.tsx` | Prefer these primitives where they already fit; avoid one-off copies. |
| Palette and light/dark theme data | `backstage/plugins/platform-ui/src/brands.ts`, `SchemeRoot.tsx` | Keep palette selection separate from appearance mode; retain saved choices and existing theme IDs. |
| Bilingual and RTL requirements | `design/decisions/bilingual-he-en.md` | Use logical properties, preserve established Hebrew copy conventions, and isolate LTR identifiers. |
| Scope and exception process | `UX-UI-PLAYBOOK.md` | UI/UX scope; document wide changes; raise a proposed rule exception for the product manager to decide. |

## Applying typography consistently

- Keep Mona Sans VF and Heebo, including in Backstage/MUI surfaces. Use the design-system roles for title, body, control, supporting, and monospace text.
- Map a component to a semantic role, then consume the corresponding shared token. Do not introduce a new literal size or weight when an existing role fits.
- Keep type-role rules in shared tokens/theme integration. Component styles may set a different role only when the hierarchy and use case justify it; wide exceptions belong in a decision record.
- Preserve specialized visualization legibility when labels are constrained by graph geometry. Record which values are chart labels and verify them separately instead of blindly enlarging geometry-bound text.
- Decorative palette modes may alter color, texture, or effects. They must not silently change the semantic type hierarchy or substitute fonts.

## Backstage boundaries

The app currently uses Backstage frontend APIs and `createUnifiedTheme` (the dependency versions are declared in `backstage/packages/app/package.json`). Verify those versions before relying on a newer API. Prefer supported theme/component overrides. Do not patch files under installed package sources or `node_modules`.
