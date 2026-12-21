# Pluto design system specification

**Status** Proposed for review. The [UX/UI working agreement](../UX-UI-PLAYBOOK.md) governs implementation.

Pluto should feel like the interface of a modern exploration game. Use clear typography, quiet working surfaces, and deliberate focus and press states. Give the planet, the potion inventory, and real workflow checkpoints room to carry the game's character. Keep requests, approvals, tables, and forms easy to read at a glance. Xbox's navigation guidance is a reference for consistent focus and orientation. [Xbox Accessibility Guideline 112](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/112)

## Typography

**Keep Mona Sans VF for English and Heebo for Hebrew.** Use the existing bundled fonts across headings, controls, and body copy. Refine the hierarchy through size, weight, and spacing.

| Role | Size / line height | Weight | Use |
| --- | --- | --- | --- |
| Feature title | 48 / 56 px desktop, 32 / 40 px narrow | 650–700 | Home feature or a comparable landmark |
| Page title | 32 / 40 px desktop, 24 / 32 px narrow | 700 | Requests, Resources, Settings |
| Section title | 24 / 32 px | 650 | Main sections and dialogs |
| Component title | 16 / 24 px | 650 | Cards and compact panel headers |
| Body | 16 / 24 px | 400 | Descriptions, forms, and substantive content |
| Controls and table cells | 14 / 24 px | 600 for controls, 400–500 for cells | Buttons, filters, and dense lists |
| Supporting text | 12 / 16 px | 500–600 | Timestamps, supplementary metadata, and compact status labels |

- Use sentence case and keep Hebrew tracking normal. Let labels and headings wrap at narrow widths. Check mixed Hebrew, English, and resource identifiers at 200% zoom.
- Use tabular numerals for aligned counts and a monospace face for identifiers or code where it improves recognition. Keep status and action labels in the UI face.

## Spacing and layout

Use an **8 px base unit** for page margins, gutters, section gaps, component padding, and control heights. Use 4 px for tight internal pairs such as a label and its hint. Border thickness and focus rings follow their own visual requirements. [Atlassian spacing](https://atlassian.design/foundations/spacing/)

| Space | Typical use |
| --- | --- |
| 4 px | Label and hint, icon optical adjustment |
| 8 px | Icon and label, adjacent controls |
| 16 px | Compact surface padding, field gaps, narrow page inset |
| 24 px | Standard panel padding, desktop column gutter |
| 32 px | Wide page inset, space between related sections |
| 48 / 64 px | Separation between major page regions |

| Available content width | Layout | Page inset | Gutter |
| --- | --- | --- | --- |
| Under 640 px | 4 columns, primary panels stack | 16 px | 16 px |
| 640–1023 px | 8 columns, split only when both panels fit | 24 px | 16 px |
| 1024 px and wider | 12 columns, based on space available beside the sidebar | 32 px | 24 px |

- Align the page title, toolbar, and main content to the same start edge. Use the full content width for data-heavy lists and cap ordinary single-column forms around 640 px.
- Keep the primary action near the relevant heading or form footer. Let toolbars wrap at narrow widths and scroll dense tables inside their own region when the columns need it.
- Use logical start and end alignment so layouts and directional icons work in Hebrew RTL. Keep focus order aligned with reading and task order.

## Buttons

Use the existing Pluto, Backstage UI, and Material UI controls. Keep the same hierarchy across themes so people's recognition of an action carries over when they switch palettes. Use theme fills and a soft, short shadow to distinguish raised actions. In dark mode, add a clear surface edge because black shadow alone provides little separation. [GitHub Primer buttons](https://primer.style/product/components/button/), [Atlassian elevation](https://atlassian.design/foundations/elevation/)

| Variant | Resting appearance | Use |
| --- | --- | --- |
| Primary | Solid theme accent with its paired foreground. Soft shadow. | The main action in a region, such as **Create a request** |
| Secondary | Surface fill, visible border, and a quieter shadow | A related action such as **View your requests** |
| Ghost | Transparent at rest, with a tinted hover and press treatment | Toolbar utilities and contextual actions |
| Destructive | Semantic danger treatment and a direct verb | The existing destructive action or confirmation |
| Icon | Standard icon size with a named target and visible focus ring | Familiar controls such as closing a dialog |

- **Geometry.** Start with an 8 px radius, 16 px inline padding, an 8 px icon gap, and 16 px icons. Use 40 px minimum height for regular desktop actions, 32 px for compact desktop toolbar actions, and 48 px for touch actions. Let longer translations increase height.
- **Elevation.** Start the light primary shadow at `0 1px 2px rgb(23 17 40 / 12%)` and the light secondary shadow at `0 1px 2px rgb(23 17 40 / 7%)`. In dark mode, use `0 1px 2px rgb(0 0 0 / 28%)` with a visible surface or border edge. Keep resting ghost controls flat.
- **States.** Give hover a slightly stronger fill or border. On press, reduce the shadow and adjust the fill without moving the target. Use a visible 2 px keyboard focus ring with a 2 px offset and a contrasting separation from the control. Disabled actions use muted styling without hover elevation. Show existing loading feedback in place and keep the label or action width stable.
- **Semantics.** Use buttons for actions and links for navigation. Name the action in text or an accessible name when the control is icon-only. Respect reduced motion for decorative transitions. [GitHub Primer button guidance](https://primer.style/product/components/button/)

## Bilingual (English–Hebrew) and RTL

Pluto supports a full RTL experience in Hebrew alongside English. See the [bilingual and RTL decision record](decisions/bilingual-he-en.md) for the complete glossary and implementation scope.

- **Full RTL shell.** In Hebrew, set `dir="rtl"` and `lang="he"` at the document root so the navigation sidebar moves to the right, portals (dialogs, popovers, tour overlays) inherit RTL, directional icons mirror, and all Hebrew UI text aligns to the right (`text-align: start`).
- **English data inside RTL.** Names, addresses, URLs, catalog identifiers, IDs, code, and JSON stay in English and use `<bdi>` isolation so punctuation and paths do not reorder. Right- vs. left-alignment of English-only values inside RTL surfaces is decided per component/table context.
- **Voice and state records.** Hebrew UI copy uses an impersonal / infinitive voice consistently (`בחירה`, `שליחה`, `לצפייה`, `יש לבחור`). Raw request state labels (`PENDING_APPROVAL`, `APPROVED`, `IN_PROGRESS`, `AWAITING_INPUT`, `SUCCEEDED`, `FAILED`, `REJECTED`, `EXPIRED`) stay exact as they are in English across both languages so badges match the API and audit trail.
- **English term under info icon.** Selected technical and infrastructure terms render in Hebrew with an accessible info icon (hover and keyboard focus) that shows the exact English term in LTR (for example `נתוני המחיקה` → `Payload`, `משאב ראשי` → `Root resource`, `מכונות וירטואליות` → `VM`).

## Color and theme system

Use the repository's current palettes as the starting point. GitHub remains the configured default, and each existing theme keeps its light and dark colors. Develop the new visual language incrementally by reviewing shared spacing, hierarchy, and interaction states on real screens. Propose palette refinements only when a screen or component gives us a specific reason to adjust them.

- Keep all existing theme choices, saved selections, theme IDs, and easter eggs. Retain the potion inventory as the theme changer. Give the active potion a readable name and selected state, and make it easy to reach on mobile and by keyboard. Keep the current relationship between the selected palette and Light, Dark, or System appearance. VS Code is a reference for separating a selectable color theme from system appearance. [VS Code themes](https://code.visualstudio.com/docs/configure/themes)
- Keep status meanings and labels stable across palettes. Keep decorative shades away from controls or text that depend on them for contrast. Check text at 4.5:1 and visual cues needed to identify controls and their states at 3:1 against adjacent colors. [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [WCAG non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

## Implementation and review

Map the spec to the existing [shared components](../backstage/plugins/platform-ui/src/components.tsx), [styles and tokens](../backstage/plugins/platform-ui/src/styles.ts), [Backstage theme](../backstage/plugins/platform-ui/src/theme.tsx), and [palette definitions](../backstage/plugins/platform-ui/src/brands.ts). Reuse the existing [scheme picker](../backstage/plugins/platform-ui/src/SchemeRoot.tsx) and [status tokens](../backstage/plugins/platform-ui/src/statusTokens.ts). Keep the proposed measurements in the shared theme layer when implementing them.

Map Secondary to Pluto's existing `outline` variant. The current theme presets reset button shadows, so apply the agreed elevation through the shared variant styles and verify it with the presets active.

Review one real page in English and Hebrew, light and dark, with narrow and wide layouts. Include button hover, focus, press, disabled and loading, a long label, and an open theme picker. Check any shared changes in a second existing theme. Record before-and-after evidence and link this spec from the implementation PR.
