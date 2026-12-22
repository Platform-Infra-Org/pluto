# Pluto UI verification audit

This audit checks typography, cards, controls, themes, layering, bilingual guidance, and Atomic Design. The table records the first pass before the signed-in review below.

| Area | Evidence and limits |
| --- | --- |
| Page titles | The first pass styled the heading wrapper. Quota's span and Settings' link retained their own Backstage body typography. The subsequent rule reaches both. Chrome computed matching typography on all seven supplied titles and the isolated Home username, at 1280 px and 600 px in light and dark. The localhost app loaded the updated rule. |
| Card and page hierarchy | CardHeader renders a heading with an explicit nested level option. Request and Dashboard blueprints disable their duplicate built-in headers. Shared card insets and a responsive Request detail grid exist. Visual agreement across route templates remains open. |
| Selects and Settings controls | Compact graph selects inherited the standard minimum height and rendered at standard size. The audit corrected the modifier. Chrome computed 40 px and 32 px on the standard and compact variants. The audit also corrected the Settings theme group margin, which was overridden by an important global declaration. Actual native menus, keyboard interaction, and Settings layout still need signed-in review. |
| Overlay layers | Shared tokens existed, but the theme passed them to a Backstage API that ignores the option and fails TypeScript. The audit applies the values to both generated MUI themes. A MUI Popover root can also be a Modal root. The generic modal rule overrode the popover slot. The audit separated those selectors and assigned temporary drawers their drawer layer. The floating picker now sits above navigation and below modal surfaces. Chrome verified computed values with representative DOM classes. Actual portal overlap and focus order remain open. |
| Hebrew and English | Settings has a Hebrew translation resource and custom layout. The bilingual document linked from the working agreement was missing. The audit restored the approved glossary from the existing docs commit `33f18bd`. Translation completeness, mixed-direction content, and actual fallback fonts remain open in context. |
| Quota loading | Component coverage exercises the initial loading status, plus quota selection and data states. The original cropped image showed the Quota header and could not establish which data state was active. |
| Design system and skills | Both skills and the working agreement describe Atomic Design, shared primitives, and review in context. The standalone guide loaded in Chrome and switched between light and dark. It remains a separate prototype, and its rendering cannot establish production component parity. |
| Git and CI | The reviewed work is local. This audit does not establish the state of a remote PR or its CI. |

## Earlier checks

- Platform UI passed 681 tests across 57 suites. Platform Requests passed 188 tests across 26 suites. The app package passed 4 tests across 2 suites.
- The workspace TypeScript check passed after the theme integration fix.
- Chrome compared the title markup supplied in the conversation using Pluto and installed Backstage styles. It also checked field dimensions and overlay slot values and opened the standalone guide.
- The localhost browser loaded Pluto's revised title stylesheet. Keycloak was unavailable during this pass.

## Signed-in review

- Restored the existing local Keycloak, LDAP, Gitea and database services and signed in with the development account. Reviewed Home, Requests, Resources, New Request, Platform Catalog, Quota, Settings and Admin in Chromium, in both languages and themes, at 1440 px and 390 px. The Dashboard URL resolved to Home for the development account.
- Across the 72 route and state captures, displayed page titles used 32/40 px at 1440 px and 24/32 px at 390 px, at weight 700. The document and page content had no horizontal overflow. The Catalog table scrolls within its own surface.
- On narrow Catalog pages, table search crowded and clipped the component heading. The Material UI table toolbar now stacks the heading and its search control in narrow containers, with the heading using the available width. Rechecked the layout in all eight language, theme and viewport combinations. The desktop toolbar retains its horizontal arrangement.
- In the mobile Catalog, keyboard activation opened the filter drawer and the nested Kind menu. Chromium measured the drawer at layer 1300 and the menu at 1350. Escape closed the menu and drawer in order and returned focus to Filters.
- A palette border token reduced the Settings profile button's focus outline to 1 px. Shared focus styles now use 2 px independently of the palette border widths. Verified the outline, keyboard menu activation, Escape and focus return, and the appearance and language controls in Settings.
- The local account showed request categories and Quota limits, with quota usage awaiting sync. Its Requests list was empty, so this run did not cover populated request details or their graphs.
- The workspace TypeScript check passed. The full workspace test suite passed 1,466 tests across 128 suites on Node 22.

## Further coverage

1. Extend the review to populated request details, graph states, and data or permission states absent from the local account. Use Atomic Design to trace each mismatch to the reusable component and verify it in page context. [Brad Frost’s Atomic Design methodology](https://atomicdesign.bradfrost.com/chapter-2/)
2. Verify visible and unobscured keyboard focus, reflow, target size, and contrast, including when a menu opens inside a dialog. Exercise empty, loading, error, and long Hebrew and English labels. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
3. Use stable Backstage UI selectors and tokens for native components, and typed Material UI theme overrides for supported legacy slots. Check real DOM structure whenever nested text or portals are involved. [Backstage UI theming](https://backstage.io/docs/getting-started/app-custom-theme/) · [MDN stacking contexts](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Positioned_layout/Stacking_context)
4. Add repeatable browser comparisons with representative data and a fixed browser environment to capture regressions in typography, geometry, and overlays. [Playwright visual comparisons](https://playwright.dev/docs/test-snapshots)
