export const SCAFFOLDER_FORM_CSS = `
/* Pluto custom RJSF templates (PlutoRjsfTemplates.tsx) & Review (PlutoReviewState.tsx) */
.sc-rjsf-object { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.sc-rjsf-title {
  margin: 0;
  font-family: var(--sc-font-title);
  font-size: var(--sc-type-component-size);
  line-height: var(--sc-type-component-line);
  font-weight: var(--sc-font-weight-strong);
  color: hsl(var(--sc-fg));
}
.sc-rjsf-desc {
  margin-top: -6px;
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  color: hsl(var(--sc-muted-fg));
}
.sc-rjsf-desc p { margin: 0; }
.sc-rjsf-object-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.sc-rjsf-object-grid.sc-rjsf-grid-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.sc-rjsf-cell { min-width: 0; }
.sc-rjsf-cell.sc-rjsf-col-full { grid-column: 1 / -1; }
.sc-rjsf-section-title {
  grid-column: 1 / -1;
  margin: 0;
  padding-block-start: var(--sc-space-2);
  font-size: var(--sc-type-component-size);
  line-height: var(--sc-type-component-line);
  font-weight: var(--sc-font-weight-strong);
}
.sc-rjsf-section-title:not(:first-child) {
  border-block-start: 1px solid hsl(var(--sc-border) / .55);
}
.sc-rjsf-mode-notice:not(:empty) {
  margin-block-start: var(--sc-space-2);
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
}
.sc-rjsf-object[data-vm-network] :is(input[id$="_network_address"], input[id$="_ip_address"], input[id$="_default_gateway"]) {
  direction: ltr;
}
.sc-rjsf-hidden { display: none; }

.sc-rjsf-array {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: var(--sc-radius);
  border: 1px solid hsl(var(--sc-border));
  background: hsl(var(--sc-muted) / .24);
  min-width: 0;
}
.sc-rjsf-array-nested {
  padding: 12px;
  border-style: dashed;
  background: hsl(var(--sc-muted) / .18);
  border-radius: var(--sc-radius-sm);
}
.sc-rjsf-array-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.sc-rjsf-array-head-copy { min-width: 0; flex: 1 1 auto; }
.sc-rjsf-array-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sc-rjsf-array-title {
  margin: 0;
  font-family: var(--sc-font-title);
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  font-weight: var(--sc-font-weight-strong);
  color: hsl(var(--sc-fg));
}
.sc-rjsf-array-count {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: hsl(var(--sc-muted));
  border: 1px solid hsl(var(--sc-border));
  color: hsl(var(--sc-fg));
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
  font-weight: var(--sc-font-weight-medium);
}
.sc-rjsf-array-desc {
  margin: 4px 0 0;
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
  color: hsl(var(--sc-muted-fg));
}
.sc-rjsf-toggle-all {
  padding: 4px 10px;
  min-height: var(--sc-button-compact-height);
  border-radius: var(--sc-radius-sm);
  border: 1px solid hsl(var(--sc-border));
  background: hsl(var(--sc-card));
  color: hsl(var(--sc-fg));
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
  font-weight: var(--sc-font-weight-semibold);
  cursor: pointer;
}
.sc-rjsf-toggle-all:hover { background: hsl(var(--sc-accent)); border-color: hsl(var(--sc-primary) / .6); }
.sc-rjsf-toggle-all:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }

.sc-rjsf-array-empty {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-radius: var(--sc-radius-sm);
  border: 1px dashed hsl(var(--sc-input));
  background: hsl(var(--sc-card));
}
.sc-rjsf-array-empty-text {
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  color: hsl(var(--sc-muted-fg));
}
.sc-rjsf-array-list { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.sc-rjsf-array-footer { display: flex; justify-content: flex-start; }

.sc-rjsf-item {
  border-radius: var(--sc-radius-sm);
  border: 1px solid hsl(var(--sc-border));
  background: hsl(var(--sc-card));
  box-shadow: 0 1px 2px hsl(var(--sc-fg) / .04);
  overflow: hidden;
  min-width: 0;
}
.sc-rjsf-item.has-error { border-color: hsl(var(--sc-destructive)); }
.sc-rjsf-item-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  background: hsl(var(--sc-muted) / .22);
  border-bottom: 1px solid transparent;
  min-height: 44px;
}
.sc-rjsf-item.is-open > .sc-rjsf-item-head { border-bottom-color: hsl(var(--sc-border) / .75); }
.sc-rjsf-item-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
  min-height: var(--sc-button-compact-height);
  padding: 2px 6px;
  border: 0;
  border-radius: var(--sc-radius-sm);
  background: transparent;
  color: hsl(var(--sc-fg));
  text-align: start;
  cursor: pointer;
}
.sc-rjsf-item-toggle:hover { background: hsl(var(--sc-accent) / .7); }
.sc-rjsf-item-toggle:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-rjsf-chevron {
  width: 18px !important;
  height: 18px !important;
  flex: 0 0 auto;
  color: hsl(var(--sc-muted-fg));
  transform: rotate(-90deg);
}
:root[dir="rtl"] .sc-rjsf-chevron:not(.is-open) { transform: rotate(90deg); }
.sc-rjsf-chevron.is-open { transform: rotate(0deg); }
.sc-rjsf-item-title {
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  font-weight: var(--sc-font-weight-semibold);
  color: hsl(var(--sc-fg));
  flex: 0 0 auto;
}
.sc-rjsf-item-summary {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
  color: hsl(var(--sc-muted-fg));
}
.sc-rjsf-item-err-badge {
  flex: 0 0 auto;
  padding: 2px 8px;
  border-radius: 999px;
  background: hsl(var(--sc-destructive) / .14);
  color: hsl(var(--sc-on-destructive));
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
  font-weight: var(--sc-font-weight-semibold);
}
.sc-rjsf-item-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}
.sc-rjsf-icon-btn {
  display: inline-grid;
  place-items: center;
  width: var(--sc-button-compact-height);
  height: var(--sc-button-compact-height);
  padding: 0;
  border-radius: var(--sc-radius-sm);
  border: 1px solid hsl(var(--sc-border));
  background: hsl(var(--sc-card));
  color: hsl(var(--sc-fg));
  cursor: pointer;
}
.sc-rjsf-icon-btn svg { width: var(--sc-button-icon-size); height: var(--sc-button-icon-size); }
.sc-rjsf-icon-btn:hover:not(:disabled) { border-color: hsl(var(--sc-primary) / .7); background: hsl(var(--sc-accent)); }
.sc-rjsf-icon-btn:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-rjsf-icon-btn:disabled { opacity: .4; cursor: not-allowed; }
.sc-rjsf-icon-btn-danger:hover:not(:disabled) {
  border-color: hsl(var(--sc-destructive));
  background: hsl(var(--sc-destructive) / .12);
  color: hsl(var(--sc-on-destructive));
}
.sc-rjsf-item-body { padding: 16px; min-width: 0; }
.sc-rjsf-array-nested .sc-rjsf-item-body { padding: 12px; }

.sc-rjsf-primitive-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.sc-rjsf-primitive-input { flex: 1 1 auto; min-width: 0; }
.sc-rjsf-primitive-input [class*="MuiInputLabel-formControl"] {
  position: absolute !important;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.sc-rjsf-add-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: var(--sc-button-compact-height);
  padding: 4px 12px;
  border-radius: var(--sc-radius-sm);
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  background: hsl(var(--sc-card));
  color: hsl(var(--sc-fg));
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  font-weight: var(--sc-font-weight-semibold);
  box-shadow: var(--sc-button-secondary-shadow);
  cursor: pointer;
}
.sc-rjsf-add-btn svg { width: var(--sc-button-icon-size); height: var(--sc-button-icon-size); }
.sc-rjsf-add-btn:hover:not(:disabled) { border-color: hsl(var(--sc-primary) / .75); background: hsl(var(--sc-accent)); }
.sc-rjsf-add-btn:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-rjsf-add-btn:disabled { opacity: .5; cursor: not-allowed; }

.sc-rjsf-errors {
  margin-bottom: 16px;
  padding: 12px 16px;
  border-radius: var(--sc-radius-sm);
  border: var(--sc-border-w) solid hsl(var(--sc-destructive));
  background: hsl(var(--sc-destructive) / .1);
  color: hsl(var(--sc-on-destructive));
}
.sc-rjsf-errors-title {
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  font-weight: var(--sc-font-weight-semibold);
  color: hsl(var(--sc-on-destructive));
  margin-bottom: 4px;
}
.sc-rjsf-errors-list {
  margin: 0;
  padding-inline-start: 20px;
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
  color: hsl(var(--sc-on-destructive));
}

/* Pluto Review step (PlutoReviewState.tsx) */
.sc-review { display: flex; flex-direction: column; gap: 16px; }
.sc-review-section {
  border-radius: var(--sc-radius);
  border: 1px solid hsl(var(--sc-border));
  background: hsl(var(--sc-card));
  padding: 16px 20px;
}
.sc-review-section-title {
  margin: 0 0 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid hsl(var(--sc-border) / .7);
  font-family: var(--sc-font-title);
  font-size: var(--sc-type-component-size);
  line-height: var(--sc-type-component-line);
  font-weight: var(--sc-font-weight-strong);
  color: hsl(var(--sc-fg));
}
.sc-review-dl { margin: 0; display: flex; flex-direction: column; gap: 10px; }
.sc-review-dl-nested { gap: 6px; }
.sc-review-row {
  display: grid;
  grid-template-columns: minmax(140px, 200px) minmax(0, 1fr);
  gap: 8px 16px;
  align-items: baseline;
  padding-bottom: 8px;
  border-bottom: 1px solid hsl(var(--sc-border) / .45);
}
.sc-review-row:last-child { padding-bottom: 0; border-bottom: 0; }
.sc-review-dt {
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  font-weight: var(--sc-font-weight-medium);
  color: hsl(var(--sc-muted-fg));
}
.sc-review-dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  color: hsl(var(--sc-fg));
}
.sc-review-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.sc-review-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: var(--sc-radius-sm);
  border: 1px solid hsl(var(--sc-border));
  background: hsl(var(--sc-muted) / .5);
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
}
.sc-review-array { display: flex; flex-direction: column; gap: 8px; }
.sc-review-item {
  border-radius: var(--sc-radius-sm);
  border: 1px solid hsl(var(--sc-border));
  background: hsl(var(--sc-muted) / .2);
  padding: 10px 12px;
}
.sc-review-item-title {
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
  font-weight: var(--sc-font-weight-semibold);
  color: hsl(var(--sc-fg));
  margin-bottom: 6px;
}

.sc-route-create [class*="MuiStepper-root"] + div:has(.sc-rjsf-array, .sc-rjsf-grid-2, .sc-review) {
  max-inline-size: 800px;
}
.sc-route-create #platform-page-content [class*="MuiStepper-root"] { max-inline-size: 640px; }
.sc-route-create #platform-page-content [class*="MuiCard-root"]:has([class*="MuiStepper-root"]) [class*="MuiCardHeader-root"] {
  padding: 20px 24px 16px !important;
}
.sc-route-create #platform-page-content [class*="MuiCard-root"]:has([class*="MuiStepper-root"]) {
  max-inline-size: 704px;
  margin-inline-end: auto;
}
.sc-route-create #platform-page-content [class*="MuiCard-root"]:has(.sc-rjsf-array, .sc-rjsf-grid-2, .sc-review) {
  max-inline-size: 848px;
}
.sc-route-create #platform-page-content [class*="MuiCard-root"]:has(.sc-rjsf-array, .sc-rjsf-grid-2, .sc-review) [class*="MuiStepper-root"] {
  max-inline-size: 800px;
}

@container pluto-content (max-width: 639px) {
  .sc-rjsf-object-grid.sc-rjsf-grid-2 { grid-template-columns: minmax(0, 1fr); }
  .sc-review-row { grid-template-columns: minmax(0, 1fr); gap: 2px; }
}
`;
