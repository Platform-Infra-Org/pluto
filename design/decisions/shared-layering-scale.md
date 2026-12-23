# Shared layering scale

## User problem

Pluto's fixed UI and overlay surfaces used scattered z-index values. That made it difficult to predict whether navigation, the theme picker, dialogs, tooltips, and Backstage surfaces would cover one another consistently.

## Decision and scope

Keep semantic layer roles, and align their numeric slots with Backstage/MUI. The initial proposal's values from 0 through 800 sit below MUI's established overlay slots, so they could leave native dialogs, snackbars, or tooltips above Pluto surfaces unexpectedly. MUI also recommends treating its z-index values as one coordinated scale.

| Role | Value | Use |
| --- | ---: | --- |
| Base / elevated / sticky | 0 / 10 / 100 | Content, local controls, sticky UI |
| Stepper / header / sidebar / FAB | 1000 / 1100 / 1200 / 1250 | Persistent navigation and controls |
| Backdrop / drawer / modal | 1290 / 1300 / 1300 | Drawers and dialogs |
| Popover / toast / tooltip | 1350 / 1400 / 1500 | Menus, notifications, help text |
| Tour / accessibility | 1600 / 1700 | Guided tour overlay and focused skip link |

The values live once in `backstage/plugins/platform-ui/src/zIndex.ts`. That module supplies both root CSS custom properties and the Backstage/MUI theme. Pluto CSS surfaces and MUI overlay slots therefore share the same source values. The floating theme picker sits above navigation and below drawers and dialogs. Its inventory stays in the picker’s stacking context. Menus portaled from a dialog sit above that dialog. Tooltips sit above popovers.

## Behavior contract

This changes visual stacking only. Dialog, drawer, navigation, picker, tour, tooltip, and notification behavior stays the same. A z-index token cannot escape an ancestor stacking context; surfaces that need to cross one must use their supported portal or root-container API. Pluto's custom dialog already portals to `document.body`.

## Before and after

Before, fixed layers used values including 1200, 1300, 1500, 1600, 2000, and 2500 without one shared scale. After, authored UI styles refer to named tokens, and the theme's MUI slots use the matching constants.

Visual review of overlapping states (theme picker, modal with a popover, drawer, tooltip, toast, and quickstart) remains open.

## Validation and ownership

Source review found no authored numeric `z-index` declarations outside the shared token module. React Flow's internal SVG pattern uses its own negative layer; it is vendor behavior and remains untouched. `git diff --check` passed. Browser checks with representative markup cover the stacking rules. Authenticated route overlap review remains open. The product manager and designer reviews the layer semantics; a frontend maintainer reviews Backstage/MUI integration.

References: [MUI z-index scale](https://mui.com/material-ui/customization/z-index/) and [MDN stacking contexts](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Positioned_layout/Stacking_context).
