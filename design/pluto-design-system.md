# Pluto Design System

**Status:** Product and design source of truth

**Implementation:** Backstage `1.53.0`, React and TypeScript

This specification defines the visual language and reusable interface parts for Pluto. Apply it to Pluto components and to supported Backstage UI and MUI theme APIs. The existing palette picker, light/dark behavior, bilingual shell, and game-inspired details remain part of the product.

## 1. Atomic design model

Use Atomic Design as a way to reason about parts and the whole, not as a mandatory folder structure or a one-way build sequence. A page can reveal a missing primitive, and a primitive can be reviewed in the context of its pages. Keep names useful to the team; do not force the chemistry labels into product UI. This follows Brad Frost's description of atoms, molecules, organisms, templates, and pages as concurrently useful views of an interface system ([Atomic Design methodology](https://atomicdesign.bradfrost.com/chapter-2/)).

| Level         | Pluto meaning                                            | Current examples / implementation                                                                                            |
| ------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Atoms**     | Tokens and single-purpose visual controls                | `--sc-*` tokens, `Button`, `Badge`, `Input`, `Textarea`, `Select`, `PixelSprite`, icon buttons                               |
| **Molecules** | A small group of atoms with one job                      | `Field` with label/control/help/error, `TermWithInfo`, picker control, search/filter control, status plus timestamp          |
| **Organisms** | A reusable interface section with its own hierarchy      | `PageHeader`, `Card` + `CardHeader` + `CardBody`, navigation shell, request list/table, catalog filter bar, approval panel   |
| **Templates** | A page layout with content slots and responsive behavior | list, detail, catalog, dashboard, settings, admin, quota, and form layouts                                                   |
| **Pages**     | A concrete route with real content and state             | Home, Requests, Request Catalog, Resources, Request detail, Dashboard, Quota, Admin, Settings, catalog and scaffolder routes |

The labels above describe responsibility, not file placement. Keep the current Backstage plugin boundaries. Promote a repeated pattern to a shared primitive when it has the same semantics and interaction; keep route-specific composition local when the content or behavior differs. Avoid creating abstractions for one-off decoration.

## 2. Foundations

### Typography

Keep the bundled Mona Sans VF for English and Heebo for Hebrew. `--sc-font-ui` and `--sc-font-title` share the same ordered stack. Use the semantic role tokens below for all authored and themed Backstage text. Palette modes may decorate type with color or effects, but cannot change its semantic scale, font family, or hierarchy.

| Role            |  Size / line height |  Weight | Use                                        |
| --------------- | ------------------: | ------: | ------------------------------------------ |
| Feature         |          48 / 56 px |     700 | Deliberate hero content    |
| Page title      |          32 / 40 px |     700 | One visible page title, including the Home greeting                  |
| Section title   |          24 / 32 px |     650 | Major section or dialog title              |
| Component title |          16 / 24 px |     650 | Card, panel, and component headings        |
| Body            |          16 / 24 px |     400 | Reading text and descriptive copy          |
| Control / label |          14 / 24 px | 500–600 | Inputs, buttons, tabs, labels, breadcrumbs |
| Supporting      |          12 / 16 px |     500 | Caption, metadata, compact status details  |
| Monospace       | inherited role size |     400 | Code, logs, technical values               |

Use sentence case and normal letter spacing. Hebrew follows the same hierarchy and uses normal tracking. At viewport widths up to 639 px, page titles use 24 / 32 px and feature titles use 32 / 40 px. Use one visible, text-only page title across Pluto and Backstage headers. Navigation icons and header actions retain their own roles.

### Spacing, layout, and surfaces

- Base unit: 8 px. Allowed fine increment: 4 px for icon alignment and small optical corrections.
- Use the spacing scale `4, 8, 16, 24, 32, 48, 64 px` (`--sc-space-*`). Page insets are 32 px wide, 24 px medium, and 16 px narrow.
- Use 8 px gaps for related controls and 16/24 px between groups. Keep form reading width at or below 640 px.
- Cards use the shared card surface, a 2 px tokenized border, 12 px radius, and aligned 24 px inline content insets. Card header and body use the same inline alignment and 16 px vertical rhythm. Use a component-title role for card headings.
- Status badges use a 24 px height, 12 / 16 px supporting type, and the shared radius. Keep badge text and any dot/shape cue clear without relying on hue alone.
- Use logical properties (`inline`, `block`, `start`, `end`) so Hebrew RTL mirrors without one-off physical offsets.
- Grid and flex layouts must wrap or collapse intentionally at narrow sizes. A route-specific exception needs a decision record if it changes a shared role.

### Buttons and controls

- Standard action minimum height: 40 px; compact height: 32 px; coarse-pointer target: 48 px.
- Use 8 px corner radius, 16 px inline padding for standard buttons, 8 px icon gap, and 16 px icons. Keep button labels at the control role.
- Variants: primary (filled accent), secondary/outline (surface and border), ghost (quiet surface on interaction), destructive (reserved for consequential destructive actions). Disabled, loading, hover, active, and focus must remain distinct and legible.
- Use a restrained 1–2 px shadow on primary/secondary controls. Dark mode uses a stronger shadow only when needed to separate the control from its surface. Do not make shadows the only boundary cue.
- Native selects, MUI Select, Backstage UI Select, menus, and theme controls use the same control typography, radius, border, focus ring, and surface roles. Menu options use at least the standard action height where the component allows it.
- Keyboard focus: 2 px visible ring with 2 px offset. Never remove focus indication.

### Color and themes

The existing theme picker controls accent palettes. It does not replace the light/dark appearance choice. Use the active palette tokens for primary, border, surface, text, status, and focus colors. Preserve the established palette inventory and easter eggs. Status meaning and accessible contrast cannot depend on accent color alone. Verify both light and dark registers, including selected, error, warning, disabled, and focus states.

## 3. Shared component contract

Prefer the shared Pluto primitives in `backstage/plugins/platform-ui/src/components.tsx`. Theme Backstage/MUI components through the supported theme integration in `theme.tsx`; use stable component APIs and classes only. Do not patch vendor source or use generated JSS class names.

- `Page` owns page language/direction and page surface.
- `PageHeader` owns the visible page `h1`, optional subtitle, and page actions.
- `CardHeader` provides a semantic heading (eventually `h2`/`h3` according to its parent page) and optional description/action.
- `Field` binds a visible label and control. Inputs/selects/textarea share control metrics and accessible states.
- Buttons, badges, dropdowns, dialogs, and picker controls share tokenized geometry and state styling.
- Theme controls keep palette selection, light/dark appearance, and persistence behavior separate and intact.

If a shared atom or molecule is visibly inconsistent, fix it once at its shared source and confirm every consumer. Do not compensate with a route-only override unless the context genuinely needs a different semantic role.

## 4. Source map

| Concern                                                | Source                                                                                         |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Tokens, authored CSS, MUI/BUI global stable hooks      | `backstage/plugins/platform-ui/src/styles.ts`                                                  |
| Supported Backstage/MUI theme overrides                | `backstage/plugins/platform-ui/src/theme.tsx`                                                  |
| Shared Pluto atoms, molecules, and page/card organisms | `backstage/plugins/platform-ui/src/components.tsx`                                             |
| Palette and light/dark behavior                        | `brands.ts`, `SchemeRoot.tsx`, `theme.tsx`                                                     |
| App shell and navigation organism                      | `AppLayoutContent.tsx`, `CustomNav.tsx`, `PageLayout.tsx`                                      |
| Route pages and templates                              | `backstage/plugins/platform-requests/src/components/` and `backstage/plugins/platform-ui/src/` |
| Hebrew/English and RTL rules                           | `design/decisions/bilingual-he-en.md`                                                          |

## 5. Exceptions and validation

Document every wide visual change under `design/decisions/`. State the affected atomic levels and routes, before/after evidence, and any remaining exceptions. A product designer may decide that an exception is useful; record it before spreading it to other pages.

Review actual rendered pages in Hebrew and English, light and dark, wide and narrow. Inspect title hierarchy, card geometry, dropdowns, control states, overflow, keyboard focus, and loading/empty/error states. Source inspection alone does not prove rendered consistency. Preserve authentication, RBAC, backend contracts, route behavior, and user data.
