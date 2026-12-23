# Cross-page UI consistency

**Status:** Shared styles implemented and reviewed in signed-in Chromium. See [verification coverage](ui-verification-audit.md).

**Scope:** Shared visual foundation for Pluto and native Backstage surfaces

## Decision

Use the design-system typography roles, control sizes, surfaces, and focus treatment across route families. Apply them at shared component and theme boundaries so Home, Requests, Catalog, Resources, Request detail, Dashboard, Quota, Admin, Settings, and native Backstage pages read as one product. Preserve each component's existing behavior and Backstage extension APIs.

## Implemented

- Applied shared page-title sizing and line height to Backstage UI headers and PluginHeader titles; aligned breadcrumb typography to the control role.
- Added a content-root semantic title rule so Backstage header variants that expose different class hooks still resolve to the same page-title size, line height, weight, and family as Pluto `PageHeader` titles.
- Standardized Pluto selects, MUI selects and menu items, and Backstage UI Select triggers, popovers, and options around the 14/24 control role and shared control heights.
- Styled the Settings appearance toggle with shared compact button sizing, typography, surfaces, focus ring, and selected state. Kept its existing theme-selection behavior.
- Aligned the catalog mode switch, navigation language/sign-out controls, and Home primary actions to the shared button geometry and typography.
- Consolidated duplicate catalog switch and cleanup shortcut rules, and removed the extra segmented-toggle border that conflicted with the new gaps.
- Standardized card and form control geometry, made card headings semantic, and removed duplicate Backstage page headings from Request and Dashboard routes.
- Kept light/dark palettes, theme picker behavior, and route/business logic unchanged.

## Review notes

- The implementation is shared through `backstage/plugins/platform-ui/src/styles.ts` and `theme.tsx`; it does not add route-specific layout overrides for every page.
- Per-page semantic hierarchy, duplicate page headings, and responsive content anatomy remain tracked in `design/TODO.md` under 4.1–4.4. They require component-level changes and are not considered complete by this visual consistency pass.
- Platform UI package validation passed (25 suites, 363 tests); Platform Requests package validation passed (2 suites, 36 tests). `git diff --check` also passed.
- Browser capture in this turn stopped at the sign-in session-restoration state. Authenticated route appearance is unverified; see [atomic-design-audit.md](atomic-design-audit.md).

## Page title follow-up

The rendered markup showed that Backstage assigns body typography directly to the Quota title span and Settings title link. The page-title rule now targets those text nodes, the Catalog heading, and Pluto headings, including the isolated name in the Home greeting. All use the same viewport breakpoint. Page titles are text-only, with icons reserved for navigation, actions, and content.

## Hebrew Catalog

Backstage's fixed left/right offsets caused chevrons to overlap selected values and placed autocomplete labels beyond the filter column in Hebrew. The shared control rules now put chevrons at the logical end. Catalog filter labels and table columns align to the reading direction. The Catalog title, filters, search, and column headings use Backstage's Hebrew translation resources. The English entity data and Backstage-generated result summary retain their source wording.

Signed-in Chromium verified the filter alignment in Hebrew and English at 390 and 1440 px in both appearance modes. Keyboard activation and dismissal worked in the mobile filter drawer and Kind menu. The populated Hebrew view verified both select chevrons and all three autocomplete labels. Quota, Settings, and Admin subpage title bars showed text only.
