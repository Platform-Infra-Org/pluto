# Shared UI foundations

## User problem

The portal used different spacing, title sizes, and button treatments across its own pages and embedded Backstage forms. Several theme presets suppressed button elevation, and wide request forms stretched farther than needed for a single column.

## Decision and scope

Apply the [design system specification](../pluto-design-system.md) through existing Pluto, Backstage UI, and Material UI components. Use an 8 px layout grid, responsive page insets and catalog columns, a common title hierarchy, restrained button shadows, and visible focus. Use the current Mona Sans VF and Heebo fonts and GitHub default palette. Each existing palette continues to supply its own colors.

Home and Request Catalog show the shared layout. Scaffolder forms use a narrower reading width. Requests, Resources, Quota, and the theme picker reuse the shared treatments. The [bilingual decision](bilingual-he-en.md) covers the matching text and direction changes.

## Behavior contract

Routes, request and approval rules, template parameters, authentication, permissions, and API contracts retain their existing behavior. The picker retains its palette choices and saved selections, and game accents remain part of the inventory and progress UI.

## Before and after

The baseline had 36 px standard desktop actions, mixed page spacing, and translated Hebrew content inside a left-sided shell. The updated shared treatment uses a 40 px desktop minimum, a 48 px touch minimum, and common spacing. The shell mirrors for Hebrew.

See the [Hebrew Home](evidence/bilingual-ui/home-he-light.png), [English Home](evidence/bilingual-ui/home-en-dark.png), and [narrow Hebrew Home](evidence/bilingual-ui/home-he-dark-mobile.png) for the two modes and layouts.

## Validation and ownership

Review the updated app on the same routes using the [playbook checklist](../../UX-UI-PLAYBOOK.md#review-before-merge). The frontend maintainer owns component and token changes. The product manager and designer reviews hierarchy and bilingual copy. Widget, template, and embedded content that comes from outside Pluto should be reviewed with its respective owner.
