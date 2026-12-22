# Atomic design audit and adoption

**Status:** Adopted; implementation pass in progress

**Scope:** Shared UI foundations and route families across Pluto and Backstage

## Why

Repeated components still looked different in context. Title rules existed for Pluto and Backstage headers, but the observed title mismatch was not confirmed in an authenticated rendered route. Page and card spacing also used unrelated values (28 px page inset, 18/20 px card header, and 17/14 px Home overrides), and card titles were generic `div` elements. The repository's previously referenced canonical design-system and playbook files were absent, so they could not guide the work.

## Chosen model

Use Atomic Design as a shared way to trace consistency across parts and pages, not as a file-layout mandate or a linear process. This matches Brad Frost's description of atoms, molecules, organisms, templates, and pages as concurrently useful levels ([Atomic Design methodology](https://atomicdesign.bradfrost.com/chapter-2/)).

| Level     | Audit scope                                                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Atoms     | Typography/spacing/color tokens; button, input, select, badge, icon and focus states                                                                               |
| Molecules | Labeled fields, selects and menus, theme controls, status metadata, search/filter controls                                                                         |
| Organisms | Shared page header, card header/body, navigation, request table, catalog filters, approval panels                                                                  |
| Templates | Home, list, catalog, detail, dashboard, quota, admin, settings, scaffolder and native Backstage layouts                                                            |
| Pages     | `/`, `/requests`, `/requests/:id`, `/request-catalog`, `/resources`, `/dashboard`, `/quota`, `/admin`, `/settings`, `/catalog`, `/create`, and other native routes |

## Implemented in this pass

- Restored `design/pluto-design-system.md` and `UX-UI-PLAYBOOK.md` as the referenced authorities, including the atomic model and review expectations.
- Updated implementation and review skills to inventory atomic levels, compare repeated uses, fix at the lowest shared matching level, and report browser-verified versus source-only findings.
- Normalized the main Backstage/Pluto page title hooks to shared page-title tokens and removed duplicate Backstage headers from Request and Dashboard routes.
- Standardized page inset and card header/body spacing against the 8 px scale. Removed Home card padding overrides that bypassed it.
- Made card titles semantic `h2` by default with an explicit `h3` option, standardized control and badge geometry, and preserved base Input/Select classes when callers provide a class name.
- Updated the working TODO with completed work and remaining per-page layout work.

## Visual review finding and limitation

The user's latest capture is the Quota header at a narrow viewport: `מכסה` (Quota) with its data-usage icon. Its page body is blank while data is pending, so the UI now gives that state an explicit status message. A separate local Chrome capture of `/requests` rendered the custom sign-in session-restoration screen (`Signing you in…`), not the authenticated Requests page. Authentication was left untouched. The Quota loading state is covered by a component test, but authenticated Hebrew/English, light/dark, wide/narrow route review remains open until a signed-in local browser session is available.

## Still open

- Review all route templates in the actual app, including header/card hierarchy, dropdown/menu behavior, spacing, light/dark, Hebrew/English and responsive states.
- Finish page-anatomy work tracked under `design/TODO.md` 4.1 and 4.3–4.4, including responsive Request detail layout and remaining Admin/Quota/Home hierarchy.
- Resolve any visual mismatch found in browser at its shared atomic source and attach before/after evidence before closing this record.
