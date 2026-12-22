# Project-wide typography alignment

## User problem

Typography had accumulated different sizes, weights, line heights, and casing across Pluto's shared styles, theme presets, graph labels, and standalone style exploration. This made hierarchy drift between screens and meant future UI work had no consistent role scale to follow.

## Decision and scope

Use Mona Sans VF with Heebo fallback as the shared UI and title stack, and the existing monospace stack for identifiers and code. Define shared weight and type-role tokens in `backstage/plugins/platform-ui/src/styles.ts`; use those roles in the MUI/Backstage theme, authored plugin styles, graph labels, inline field styles, and the standalone `design/pluto-style-guide/` prototype.

The role scale is feature 48/56, page 32/40, section 24/32, component and body 16/24, control 14/24, and supporting text 12/16. Feature titles reduce at narrow widths. Theme presets retain their palette and decorative effects while sharing typography hierarchy. Text casing and tracking use sentence case and normal tracking, including Hebrew.

This is a presentation-only change. Routes, APIs, form behavior, request and approval rules, authentication, and RBAC are unchanged.

## Behavior contract

Typography tokens affect rendering only. Existing labels, data, actions, permissions, and workflow states keep their current meaning and behavior. Graph labels remain supporting text so they continue to fit their existing nodes.

## Before and after

Before, authored styles used several off-scale pixel values and mode-specific title treatments. After, app and prototype typography reference the shared role scale and weights while retaining each palette's colors and visual accents.

Before-and-after screenshots for this typography sweep have not yet been captured. Visual review remains open across light and dark themes, Hebrew RTL, English, and narrow layouts.

## Validation and ownership

Source review covered the authored styles in `backstage/plugins`, `backstage/packages/app/src`, and `design/pluto-style-guide/`. Remaining numeric font declarations are the variable font-face weight ranges and the MUI theme's 16 px base size; zero line-height declarations are used for icon/layout alignment. `git diff --check` is the final whitespace check. Tests and a running-app visual pass have not been run in this sweep.

The product manager and designer reviews hierarchy, copy, and bilingual presentation. A frontend maintainer reviews token integration and component behavior.
