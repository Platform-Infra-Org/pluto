/**
 * Shared stacking order for Pluto CSS and the Backstage/MUI theme.
 *
 * The values follow MUI's established overlay slots so native Backstage
 * components and Pluto surfaces remain in the same predictable layer system.
 */
export const Z_INDEX = {
  base: 0,
  elevated: 10,
  sticky: 100,
  stepper: 1000,
  header: 1100,
  sidebar: 1200,
  fab: 1250,
  backdrop: 1290,
  drawer: 1300,
  modal: 1300,
  popover: 1350,
  toast: 1400,
  tooltip: 1500,
  tour: 1600,
  accessibility: 1700,
} as const;

export const Z_INDEX_CSS = `
  --sc-z-base: ${Z_INDEX.base};
  --sc-z-elevated: ${Z_INDEX.elevated};
  --sc-z-sticky: ${Z_INDEX.sticky};
  --sc-z-stepper: ${Z_INDEX.stepper};
  --sc-z-fab: ${Z_INDEX.fab};
  --sc-z-header: ${Z_INDEX.header};
  --sc-z-sidebar: ${Z_INDEX.sidebar};
  --sc-z-backdrop: ${Z_INDEX.backdrop};
  --sc-z-drawer: ${Z_INDEX.drawer};
  --sc-z-modal: ${Z_INDEX.modal};
  --sc-z-popover: ${Z_INDEX.popover};
  --sc-z-toast: ${Z_INDEX.toast};
  --sc-z-tooltip: ${Z_INDEX.tooltip};
  --sc-z-tour: ${Z_INDEX.tour};
  --sc-z-accessibility: ${Z_INDEX.accessibility};
`;
