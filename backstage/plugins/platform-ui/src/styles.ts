// A self-contained shadcn-style design layer (tokens + component classes),
// injected globally. Colors are HSL triplets in CSS variables so the color
// picker can swap the accent live. Scoped under `.sc` so it never fights
// Backstage's own MUI styles outside our pages.
import { statusTokenCss } from './statusTokens';
import { greekCss } from './greek';
import { foudreCss } from './foudre';
import { slushCss } from './slush';
import { brandsCss } from './brands';
import { spiderverseCss } from './spiderverse';
import { hanamiCss } from './hanami';
import { nightshadeCss } from './nightshade';
import { rimefastCss } from './rimefast';
import { egyptianCss } from './egyptian';
import { STARFIELD } from './starfield';
import { Z_INDEX_CSS } from './zIndex';

export const SHADCN_CSS = `
/* GitHub's product typeface is bundled locally so every Pluto installation
   renders consistently. Heebo supplies the Hebrew glyphs Mona Sans lacks. */
@font-face {
  font-family: 'Mona Sans VF';
  src: url('/fonts/mona-sans-vf.woff2') format('woff2 supports variations'),
       url('/fonts/mona-sans-vf.woff2') format('woff2-variations');
  font-weight: 200 900;
  font-stretch: 75% 125%;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Heebo';
  src: url('/fonts/heebo.woff2') format('woff2');
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}
.sc, .sc * { box-sizing: border-box; }
/* The host for the animated mode ornaments — SchemeRoot mounts it once, and a
   mode sheet turns on the child it wants. Hidden by default and pointer-events
   none, so a mode that claims nothing costs one empty fixed box. Kept OUT of
   the mode sheets because the default must be off for every mode at once, and
   a per-mode default is a per-mode chance to forget one. */
.sc-mode-art { position: fixed; inset: 0; z-index: var(--sc-z-base); overflow: hidden; pointer-events: none; }
.sc-mode-art > * { display: none; position: absolute; }
/* Tokens live on :root so BOTH our .sc components and the MUI/Backstage reskin
   below read the same variables (and follow the color picker). */
:root {
  /* 8-bit, softened: the shadow keeps its offset and its hard edge — that is
     the pixel signature — but drops most of its weight, and corners are rounded
     rather than square. Chunky 2px outlines stay.
     The house radius is the soft one the modern references converge on; the
     border width beside it is what still separates one mode from the next. */
  --sc-radius: 12px;
  --sc-radius-sm: 8px;
  /* The horizontal inset of a field's own text. The label that names it reads
     the same variable, so the two cannot drift: MUI positions a standard-variant
     label at left:0 because that variant has no box, and we give it one. */
  --sc-field-x: 10px;
  --sc-button-height: 40px;
  --sc-button-compact-height: 32px;
  --sc-badge-height: 24px;
  --sc-button-icon-size: 16px;
  --sc-button-gap: 8px;
  --sc-border-w: 2px;
  --sc-shadow: 3px 3px 0 hsl(var(--sc-fg) / .16);
  --sc-font-ui: 'Mona Sans VF', 'Heebo', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans Backtick Fix', 'Noto Sans', Helvetica, Arial, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji';
  /* Keep a separate title token so a visual mode can tune headings without
     changing the readable application font used by controls and body copy. */
  --sc-font-title: 'Mona Sans VF', 'Heebo', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans Backtick Fix', 'Noto Sans', Helvetica, Arial, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji';
  --sc-font-mono: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
  --sc-font-weight-regular: 400;
  --sc-font-weight-medium: 500;
  --sc-font-weight-semibold: 600;
  --sc-font-weight-strong: 650;
  --sc-font-weight-bold: 700;
  --sc-type-feature-size: 48px;
  --sc-type-feature-line: 56px;
  --sc-type-page-size: 32px;
  --sc-type-page-line: 40px;
  --sc-type-section-size: 24px;
  --sc-type-section-line: 32px;
  --sc-type-component-size: 16px;
  --sc-type-component-line: 24px;
  --sc-type-body-size: 16px;
  --sc-type-body-line: 24px;
  --sc-type-control-size: 14px;
  --sc-type-control-line: 24px;
  --sc-type-support-size: 12px;
  --sc-type-support-line: 16px;
  --sc-space-1: 4px;
  --sc-space-2: 8px;
  --sc-space-4: 16px;
  --sc-space-6: 24px;
  --sc-space-8: 32px;
  --sc-space-12: 48px;
  --sc-space-16: 64px;
  ${Z_INDEX_CSS}
  --sc-unit: 8px;
  --sc-button-shadow: 0 1px 2px rgb(23 17 40 / 12%);
  --sc-button-secondary-shadow: 0 1px 2px rgb(23 17 40 / 7%);
  --sc-nav-w: 240px;
  --sc-bg: 240 10% 98%;
  --sc-fg: 240 10% 12%;
  --sc-card: 0 0% 100%;
  --sc-card-fg: 240 10% 12%;
  --sc-muted: 240 5% 96%;
  --sc-muted-fg: 240 4% 46%;
  --sc-border: 240 6% 90%;
  --sc-input: 240 6% 56%;
  --sc-input-bg: hsl(var(--sc-fg) / .02);
  color-scheme: light;
  --sc-primary: 250 52% 55%;
  --sc-primary-fg: 0 0% 100%;
  --sc-ring: 250 52% 55%;
  --sc-accent: 240 5% 95%;
  --sc-accent-fg: 240 6% 20%;
  --sc-success: 152 42% 40%;
  --sc-warning: 35 68% 47%;
  --sc-destructive: 0 60% 51%;
}
:root.sc-dark {
  --sc-button-shadow: 0 1px 2px rgb(0 0 0 / 28%);
  --sc-button-secondary-shadow: var(--sc-button-shadow);
  --sc-bg: 240 10% 3.9%;
  --sc-fg: 0 0% 98%;
  --sc-card: 240 10% 6.5%;
  --sc-card-fg: 0 0% 98%;
  --sc-muted: 240 3.7% 15.9%;
  --sc-muted-fg: 240 5% 64.9%;
  --sc-border: 240 3.7% 16.9%;
  --sc-input: 240 5% 47%;
  --sc-input-bg: hsl(var(--sc-fg) / .03);
  color-scheme: dark;
  --sc-accent: 240 3.7% 15.9%;
  --sc-accent-fg: 0 0% 98%;
}
${statusTokenCss()}
${greekCss()}
${foudreCss()}
${slushCss()}
${brandsCss()}
${spiderverseCss()}
${hanamiCss()}
${nightshadeCss()}
${rimefastCss()}
${egyptianCss()}
.sc, .sc * {
  /* Use the same readable font stack throughout the application. */
  font-family: var(--sc-font-ui);
  color: hsl(var(--sc-fg));
}
.sc, .sc * { font-size: max(var(--sc-type-support-size), 1em); }

/* ===== Reskin the Backstage/MUI native pages (catalog, scaffolder, search,
   settings…) to the shadcn look, driven by the same tokens + color picker. =====

   UPGRADE STABILITY: we target the most stable hook available for each element:
   - MUI global classes (.MuiButton-*, .MuiCard-*, .MuiTable-*, …)  — public API.
   - Backstage UI (bui) CSS variables (--bui-*) + [data-variant]     — public API.
   - react-flow classes (.react-flow__*)                            — public API.
   These carry the bulk of the reskin and survive upgrades.
   Backstage's own components (Header, InfoCard, ItemCardHeader, SidebarPage)
   and the catalog/dependency graph are styled in theme.tsx through the style
   hooks their components register. MUI applies those by component NAME, which
   a production build never mangles — unlike generated class names, which
   become jss<n> there. Nothing here may name one: styles.test.ts fails on it. */

/* [stable: bui tokens] retarget bui's surface/text/border/radius/status tokens
   to the picker. These CSS variables are the primary, upgrade-safe mechanism
   for bui components, and until this block was filled in only five of canon's
   ~140 were mapped — so every canon surface on an entity page (six kinds),
   /notifications and the TechDocs entity card rendered as a Backstage hex.

   THE SELECTOR LIST IS LOAD-BEARING, ALL THREE OF IT. Canon declares its light
   set at ":root, [data-theme-mode='light']" and its dark set at
   "[data-theme-mode='dark']", and the app puts data-theme-mode on <body>.
   Custom properties inherit, so <body>'s own declaration beats anything
   inherited from <html>: a bare :root here is DEAD in the dark register, which
   is exactly how the five original overrides shipped broken (measured:
   html --bui-bg-solid = ours, body --bui-bg-solid = canon's pale blue). Naming
   both data-theme-mode values puts our declaration on the same element canon
   declares on, where it wins. styles.test.ts pins the selector list, because
   the failure is invisible in light — the register people check first. */
:root,
[data-theme-mode="light"],
[data-theme-mode="dark"] {
  /* grounds */
  --bui-bg-app: hsl(var(--sc-bg));
  --bui-bg-neutral-1: hsl(var(--sc-card));
  --bui-bg-neutral-1-hover: hsl(var(--sc-card) / 0.92);
  --bui-bg-neutral-1-pressed: hsl(var(--sc-card) / 0.85);
  --bui-bg-neutral-1-disabled: hsl(var(--sc-card) / 0.5);
  --bui-bg-neutral-2: hsl(var(--sc-muted));
  --bui-bg-neutral-2-hover: hsl(var(--sc-muted) / 0.92);
  --bui-bg-neutral-2-pressed: hsl(var(--sc-muted) / 0.85);
  --bui-bg-neutral-2-disabled: hsl(var(--sc-muted) / 0.5);
  --bui-bg-neutral-3: hsl(var(--sc-accent));
  --bui-bg-neutral-3-hover: hsl(var(--sc-accent) / 0.92);
  --bui-bg-neutral-3-pressed: hsl(var(--sc-accent) / 0.85);
  --bui-bg-neutral-3-disabled: hsl(var(--sc-accent) / 0.5);
  /* neutral-4 is the only one whose base is already translucent, so its states
     step the alpha UP rather than down — same visible cue, right direction. */
  --bui-bg-neutral-4: hsl(var(--sc-border) / 0.35);
  --bui-bg-neutral-4-hover: hsl(var(--sc-border) / 0.45);
  --bui-bg-neutral-4-pressed: hsl(var(--sc-border) / 0.5);
  --bui-bg-neutral-4-disabled: hsl(var(--sc-border) / 0.18);
  /* --bui-bg-inherit needs no entry: canon defines it as var(--bui-bg-app) at a
     plain :root, so mapping bg-app carries it. */

  /* the solid (primary) surface */
  --bui-bg-solid: hsl(var(--sc-primary));
  --bui-bg-solid-hover: hsl(var(--sc-primary) / 0.92);
  --bui-bg-solid-pressed: hsl(var(--sc-primary) / 0.85);
  --bui-bg-solid-disabled: hsl(var(--sc-primary) / 0.5);
  --bui-fg-solid: hsl(var(--sc-primary-fg));
  --bui-fg-solid-disabled: hsl(var(--sc-primary-fg) / 0.55);
  --bui-accent-bg: hsl(var(--sc-primary));
  --bui-accent-bg-hover: hsl(var(--sc-primary) / 0.9);
  --bui-accent-bg-disabled: hsl(var(--sc-primary) / 0.5);
  --bui-accent-fg: hsl(var(--sc-primary-fg));
  --bui-accent-fg-disabled: hsl(var(--sc-primary-fg) / 0.55);

  /* ink */
  --bui-fg-primary: hsl(var(--sc-fg));
  --bui-fg-secondary: hsl(var(--sc-muted-fg));
  --bui-fg-disabled: hsl(var(--sc-muted-fg) / 0.55);
  --bui-fg-link: hsl(var(--sc-primary));

  /* edges and focus */
  --bui-border-1: hsl(var(--sc-border));
  --bui-border-2: hsl(var(--sc-border) / 0.6);
  --bui-border-focus: hsl(var(--sc-ring));
  --bui-ring: hsl(var(--sc-ring));
  --bui-shadow: var(--sc-shadow);

  /* shape. --bui-radius-full is deliberately NOT mapped: it is the pill, and it
     must stay 9999px or every canon pill becomes a rounded rectangle. */
  --bui-radius-1: var(--sc-radius-sm);
  --bui-radius-2: var(--sc-radius-sm);
  --bui-radius-3: var(--sc-radius-sm);
  --bui-radius-4: var(--sc-radius);
  --bui-radius-5: var(--sc-radius);
  --bui-radius-6: var(--sc-radius);

  /* Status, wholesale. A half-mapped family puts one themed badge beside one
     vanilla one on the same card, which reads as a bug rather than a palette,
     so every member of every ramp is here or none would be.
     The shape follows the badges (.sc-badge-*): a translucent fill of the
     status hue, with the measured on-* ink over it. --sc-on-* clears 5:1
     against both the card and the dither cell in both registers
     (statusTokens.ts), so it clears any tint between them too. There is no
     --sc-info / --sc-announcement token: canon's informational ramp is the
     accent, so it takes --sc-primary. */
  --bui-fg-positive: hsl(var(--sc-on-success));
  --bui-fg-negative: hsl(var(--sc-on-destructive));
  --bui-fg-warning: hsl(var(--sc-on-warning));
  --bui-fg-announcement: hsl(var(--sc-primary));
  --bui-fg-success: hsl(var(--sc-on-success));
  --bui-fg-danger: hsl(var(--sc-on-destructive));
  --bui-fg-info: hsl(var(--sc-primary));
  --bui-bg-success: hsl(var(--sc-success) / 0.16);
  --bui-bg-danger: hsl(var(--sc-destructive) / 0.16);
  --bui-bg-warning: hsl(var(--sc-warning) / 0.16);
  --bui-bg-info: hsl(var(--sc-primary) / 0.16);
  --bui-fg-success-on-bg: hsl(var(--sc-on-success));
  --bui-fg-danger-on-bg: hsl(var(--sc-on-destructive));
  --bui-fg-warning-on-bg: hsl(var(--sc-on-warning));
  --bui-fg-info-on-bg: hsl(var(--sc-primary));
  --bui-border-success: hsl(var(--sc-success));
  --bui-border-danger: hsl(var(--sc-destructive));
  --bui-border-warning: hsl(var(--sc-warning));
  --bui-border-info: hsl(var(--sc-primary));

  --bui-positive-bg: hsl(var(--sc-success) / 0.16);
  --bui-positive-bg-hover: hsl(var(--sc-success) / 0.22);
  --bui-positive-bg-disabled: hsl(var(--sc-success) / 0.1);
  --bui-positive-bg-subdued: hsl(var(--sc-success) / 0.1);
  --bui-positive-bg-subdued-hover: hsl(var(--sc-success) / 0.16);
  --bui-positive-bg-subdued-disabled: hsl(var(--sc-success) / 0.06);
  --bui-positive-border: hsl(var(--sc-success));
  --bui-positive-fg: hsl(var(--sc-on-success));
  --bui-positive-fg-disabled: hsl(var(--sc-on-success) / 0.55);
  --bui-positive-fg-subdued: hsl(var(--sc-on-success));
  --bui-positive-fg-subdued-disabled: hsl(var(--sc-on-success) / 0.55);

  --bui-negative-bg: hsl(var(--sc-destructive) / 0.16);
  --bui-negative-bg-hover: hsl(var(--sc-destructive) / 0.22);
  --bui-negative-bg-disabled: hsl(var(--sc-destructive) / 0.1);
  --bui-negative-bg-subdued: hsl(var(--sc-destructive) / 0.1);
  --bui-negative-bg-subdued-hover: hsl(var(--sc-destructive) / 0.16);
  --bui-negative-bg-subdued-disabled: hsl(var(--sc-destructive) / 0.06);
  --bui-negative-border: hsl(var(--sc-destructive));
  --bui-negative-fg: hsl(var(--sc-on-destructive));
  --bui-negative-fg-disabled: hsl(var(--sc-on-destructive) / 0.55);
  --bui-negative-fg-subdued: hsl(var(--sc-on-destructive));
  --bui-negative-fg-subdued-disabled: hsl(var(--sc-on-destructive) / 0.55);

  --bui-warning-bg: hsl(var(--sc-warning) / 0.16);
  --bui-warning-bg-hover: hsl(var(--sc-warning) / 0.22);
  --bui-warning-bg-disabled: hsl(var(--sc-warning) / 0.1);
  --bui-warning-bg-subdued: hsl(var(--sc-warning) / 0.1);
  --bui-warning-bg-subdued-hover: hsl(var(--sc-warning) / 0.16);
  --bui-warning-bg-subdued-disabled: hsl(var(--sc-warning) / 0.06);
  --bui-warning-border: hsl(var(--sc-warning));
  --bui-warning-fg: hsl(var(--sc-on-warning));
  --bui-warning-fg-disabled: hsl(var(--sc-on-warning) / 0.55);
  --bui-warning-fg-subdued: hsl(var(--sc-on-warning));
  --bui-warning-fg-subdued-disabled: hsl(var(--sc-on-warning) / 0.55);

  --bui-announcement-bg: hsl(var(--sc-primary) / 0.16);
  --bui-announcement-bg-hover: hsl(var(--sc-primary) / 0.22);
  --bui-announcement-bg-disabled: hsl(var(--sc-primary) / 0.1);
  --bui-announcement-bg-subdued: hsl(var(--sc-primary) / 0.1);
  --bui-announcement-bg-subdued-hover: hsl(var(--sc-primary) / 0.16);
  --bui-announcement-bg-subdued-disabled: hsl(var(--sc-primary) / 0.06);
  --bui-announcement-border: hsl(var(--sc-primary));
  --bui-announcement-fg: hsl(var(--sc-primary));
  --bui-announcement-fg-disabled: hsl(var(--sc-primary) / 0.55);
  --bui-announcement-fg-subdued: hsl(var(--sc-primary));
  --bui-announcement-fg-subdued-disabled: hsl(var(--sc-primary) / 0.55);
  /* --bui-gray-1..11 stay canon's own neutral ramp: it is raw, a mode-token
     ladder mapped onto it can invert in one register, and no measured element
     resolves through one. */
}
/* [stable: data-variant] primary bui buttons resolve their own token — the
   [data-variant] attribute is a stable hook; the class fragment is only a scope. */
[data-variant="primary"][class*="bui-Button"] { background-color: hsl(var(--sc-primary)) !important; color: hsl(var(--sc-primary-fg)) !important; }
[data-variant="primary"][class*="bui-Button"]:hover { background-color: hsl(var(--sc-primary) / 0.9) !important; }
[class*="bui-ButtonLink"], [class*="bui-Button"] { border-radius: var(--sc-radius) !important; }
body {
  background: hsl(var(--sc-bg));
  font-size: var(--sc-type-body-size);
  line-height: var(--sc-type-body-line);
} /* BackstageContent bg moved to theme.tsx (BackstageContent.styleOverrides.root) */
/* cards / surfaces */
/* cards/surfaces via stable MUI classes. The InfoCard header is styled in the
   theme (BackstageInfoCard.styleOverrides.header). */
/* The two elevation classes are the ONE exception to the substring form:
   [class*="MuiPaper-elevation1"] also matches MuiPaper-elevation10 through -19
   (MUI v4 goes to 24, and 8 is the default menu Paper), which would give every
   menu and popover the card treatment. The generator emits key-counter, so an
   anchored trailing dash matches every suffixed spelling and nothing else. */
[class*="MuiCard-root"],
.MuiPaper-elevation1, [class*="MuiPaper-elevation1-"],
.MuiPaper-elevation2, [class*="MuiPaper-elevation2-"],
[class*="MuiAccordion-root"] {
  background-color: hsl(var(--sc-card)) !important; color: hsl(var(--sc-fg));
  border: var(--sc-border-w) solid hsl(var(--sc-border)) !important;
  box-shadow: var(--sc-shadow) !important;
  border-radius: var(--sc-radius) !important; }
.MuiInputBase-root, .MuiOutlinedInput-root { border-radius: var(--sc-radius-sm) !important; }
.MuiMenu-paper, .MuiAutocomplete-paper {
  background-color: hsl(var(--sc-card)) !important;
  color: hsl(var(--sc-fg)) !important;
  border: var(--sc-border-w) solid hsl(var(--sc-border)) !important;
  border-radius: var(--sc-radius) !important;
  box-shadow: var(--sc-shadow) !important;
}
/* Popups we do not render ourselves — Backstage's Login Required prompt, the
   unregister confirmation — come out of the canon dialog primitive with square
   corners and no edge, which reads as a foreign box dropped on the page. Same
   surface treatment as every other card. MuiDialog-paper covers the plugins
   still on MUI dialogs. */
[class*="bui-DialogInner"], .MuiDialog-paper {
  background-color: hsl(var(--sc-card)) !important;
  color: hsl(var(--sc-fg)) !important;
  border: var(--sc-border-w) solid hsl(var(--sc-border)) !important;
  border-radius: var(--sc-radius) !important;
  overflow: hidden; /* so the header and footer edges follow the corners */
  /* Valid modal shadow across every scheme: appending var(--sc-shadow) to a
     shadow list was invalid CSS whenever a scheme set --sc-shadow: none, which
     caused browsers to drop the entire box-shadow declaration. */
  box-shadow: 0 16px 40px hsl(0 0% 0% / .22) !important;
}
:root.sc-dark :is([class*="bui-DialogInner"], .MuiDialog-paper) {
  box-shadow: 0 20px 48px hsl(0 0% 0% / .48) !important;
}
[class*="MuiOutlinedInput-notchedOutline"] { border-color: hsl(var(--sc-input)) !important; }
[class*="MuiOutlinedInput-root"]:not(.Mui-disabled) { background: var(--sc-input-bg); }
[class*="MuiOutlinedInput-root"].Mui-disabled { opacity: .55; background: hsl(var(--sc-muted) / .5); cursor: not-allowed; }
[class*="MuiOutlinedInput-root"].Mui-focused:not(.Mui-error) [class*="MuiOutlinedInput-notchedOutline"] { border-color: hsl(var(--sc-ring)) !important; }
.sc-route-create [class*="MuiOutlinedInput-root"].Mui-focused:has(:focus-visible) { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
[class*="MuiOutlinedInput-root"].Mui-error [class*="MuiOutlinedInput-notchedOutline"] { border-color: hsl(var(--sc-destructive)) !important; }
[class*="MuiFormHelperText-root"].Mui-error,
[class*="MuiFormLabel-root"].Mui-error,
[class*="MuiInputLabel-root"].Mui-error,
[class*="MuiFormLabel-asterisk"].Mui-error,
[class*="MuiSvgIcon-colorError"] { color: hsl(var(--sc-on-destructive)) !important; }
[class*="MuiFormLabel-asterisk"] { color: hsl(var(--sc-on-destructive)); }
[class*="MuiCheckbox-root"]:has(input:focus-visible),
[class*="MuiRadio-root"]:has(input:focus-visible),
[class*="MuiSwitch-root"]:has(input:focus-visible) {
  outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px;
  border-radius: var(--sc-radius-sm);
}
/* [flare] Loading is a loading screen. Backstage's Progress is MUI LinearProgress,
   so this pair reaches every native page: catalog, scaffolder, search, techdocs.
   The bar is 4px cells, and MUI's own transform transition has to go or it
   interpolates between the steps and the marching turns back into a slide. */
.MuiLinearProgress-root {
  height: 12px !important;
  background: hsl(var(--sc-muted)) !important;
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius);
  overflow: hidden;
}
/* MUI drives the indeterminate bar by animating a transform on a partial-width
   element, on a cubic-bezier. All of it goes: the bar fills the track and the
   cells do the moving, which is how a loading bar looked before easing existed. */
.MuiLinearProgress-bar {
  /* Transparent, not accent: the gaps have to show the track or the cells are
     invisible — a half-alpha accent over a solid accent is just the accent. */
  background-color: transparent !important;
  transition: none !important;
  transform: none !important;
  width: 100% !important;
  animation: none !important;
  background-image: repeating-linear-gradient(90deg,
    hsl(var(--sc-primary)) 0 8px, transparent 8px 16px);
}
/* The catalog spins a CircularProgress rather than the linear one, and a
   smoothly rotating ring is the least 8-bit object in the app. The svg goes and
   a square block takes its place, turned in eighths by the motion block below.
   The element itself stays: it carries role="progressbar". */
.MuiCircularProgress-root {
  width: 20px !important; height: 20px !important;
  display: inline-flex !important; align-items: center; justify-content: center;
  /* MUI rotates the root smoothly and continuously. Left on, it compounds with
     the stepped turn below and the block wobbles instead of flipping frames. */
  animation: none !important;
  transform: none !important;
}
.MuiCircularProgress-root svg { display: none; }
.MuiCircularProgress-root::after {
  content: '';
  width: 14px; height: 14px;
  background: hsl(var(--sc-primary));
  border: var(--sc-border-w) solid hsl(var(--sc-fg) / .35);
}
/* Apply the application font to native surfaces too: headings, body, table
   cells, inputs, menus and tooltips. */
body, body *, input, select, textarea, button, optgroup {
  font-family: var(--sc-font-ui) !important;
}
body { font-optical-sizing: auto; }
/* Icon fonts are glyph lookups, not text — leave them alone or every icon
   turns into a letter. */
.material-icons, .material-icons-outlined, .MuiIcon-root, [class*="material-icons"],
[class*="MuiSvgIcon-root"], [class*="MuiSvgIcon-root"] * {
  font-family: 'Material Icons' !important;
}
[class*="MuiSvgIcon-root"] { font-family: inherit !important; }
/* ...except a stepper's number. MuiStepIcon is an SvgIcon whose <text> is a
   digit, not a glyph lookup: the rule above handed it the icon font, which has
   no digits, so it fell back to the browser's serif. Its 12px is what MUI's
   y=16 baseline in the 24px circle is drawn for; the inherited 14.6px sat the
   digit high. Declared after the icon rule, which it must outrank. */
[class*="MuiStepIcon-text"] {
  font-family: var(--sc-font-ui) !important;
  font-size: var(--sc-type-support-size) !important;
}

/* ===== Native Backstage pages use Pluto's shared UI foundation =====
   Catalog, scaffolder, search and settings are built from MUI components we
   don't own, so they are matched by MUI's global classes — the public, stable
   hooks. Shared type roles apply to chrome and content. BackstageContentHeader-title,
   BackstageItemCardHeader and
   BackstageAutocomplete-label carry the same font/text-transform, set in
   theme.tsx instead since class*= hooks on those three don't survive a
   production build. */
[class*="MuiButton-root"], .MuiTab-root, .MuiChip-root, .MuiTableCell-head,
.MuiTableSortLabel-root, .MuiFormLabel-root, .MuiInputLabel-root,
[class*="bui-Button"] {
  font-family: var(--sc-font-ui) !important;
  text-transform: none !important;
  letter-spacing: normal !important;
}
/* Shared title face for MUI headings and smaller native breadcrumbs. */
[class*="MuiTypography-h1"], [class*="MuiTypography-h2"], [class*="MuiTypography-h3"],
[class*="MuiTypography-h4"], [class*="MuiTypography-h5"], [class*="MuiTypography-h6"],
[class*="MuiCardHeader-title"], .MuiDialogTitle-root, .MuiAlertTitle-root,
[class*="bui-HeaderBreadcrumb"] {
  font-family: var(--sc-font-title) !important;
  text-transform: none !important;
  letter-spacing: normal !important;
  font-weight: var(--sc-font-weight-semibold) !important;
}
[class*="bui-HeaderBreadcrumb"], [class*="bui-PluginHeaderBreadcrumbs"] {
  font-size: var(--sc-type-control-size) !important;
  line-height: var(--sc-type-control-line) !important;
  font-weight: var(--sc-font-weight-medium) !important;
}
/* The one bui surface with no rule here: PluginHeader ships its own white
   ground and black ink, measured rgb(255,255,255) on a production build while
   the mode's card was 42 45% 98%. Every potion is affected, so this is
   app-wide rather than route-scoped.
   Ground and ink only, deliberately: the substring hook matches the whole
   PluginHeader family — Toolbar, ToolbarContent, ToolbarIcon, ToolbarName,
   Breadcrumbs — so any edge declared here is drawn seven times over, once
   under the icon, once under the title and once under the bar. Colour
   inherits harmlessly down that tree; a border does not. */
[class*="bui-PluginHeader"] {
  background: hsl(var(--sc-card)) !important;
  color: hsl(var(--sc-fg)) !important;
}
/* bui draws its own hairline under the toolbar as well. With the header now on
   the card ground the rule separates nothing, and it read as a third stray
   underline beneath the two above. */
[class*="bui-PluginHeaderToolbar"] {
  border-bottom: none !important;
}
/* Over one of our pages, the bar uses the page's gutter (.sc-page, 32px)
   rather than bui's 20px, so its title and actions line up with the content
   edges below instead of sticking out past them. */
[class*="bui-PluginHeader"]:has(+ .sc-page) {
  padding: 12px 32px !important;
}
/* Equal space above and below, set here rather than through bui's
   --bui-plugin-header-* variables, whose top and bottom come from different
   rules and could leave the actions sitting high in the bar. */
[class*="bui-PluginHeader"]:has(+ .sc-page) > [class*="bui-PluginHeaderToolbar"] {
  padding-bottom: 0 !important;
}
.sc-route-task [class*="bui-PluginHeaderToolbar"]:has(> [class*="bui-PluginHeaderToolbarContent"]) {
  flex-wrap: wrap;
  gap: 8px 16px;
  padding-block: 8px;
}
.sc-route-task [class*="bui-PluginHeaderToolbarContent"] {
  flex: 1 1 min(100%, 24rem);
  min-inline-size: 0;
}
.sc-route-task [class*="bui-PluginHeaderBreadcrumbs"] ol {
  flex-wrap: wrap;
  gap: 4px 10px;
  line-height: var(--sc-type-control-line);
}
.sc-route-task [class*="bui-PluginHeaderBreadcrumbs"] li[data-current] {
  flex: 0 1 auto;
  max-inline-size: 100%;
}
.sc-route-task [class*="bui-PluginHeaderBreadcrumbs"] li[data-current] [data-truncate] {
  min-inline-size: 0;
  overflow: visible;
  white-space: normal;
  overflow-wrap: anywhere;
}
/* Three canon components that read a different token from the one the map
   fills, so mapping alone leaves them looking like Backstage on an entity
   page. Measured on a group page with the map in place: --bui-border-1 was
   correctly our gold and --bui-fg-link correctly our accent, and neither
   reached the screen.
   Card draws no border at all and takes canon's 8px, beside MUI cards at
   var(--sc-radius) — two card shapes on one page. Link colours itself from
   --bui-fg-primary, so every link on those pages rendered as body text.
   No !important: these must lose to a mode sheet, which says the same thing
   at higher specificity when it wants something else (foudre's links are
   muted and underlined on purpose). Canon ships inside @layer, and an
   unlayered author rule beats a layered one whatever the order. */
[class~="bui-Card"] {
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius);
}
/* The card's own parts must NOT take that edge. A substring hook here matches
   bui-CardHeader and bui-CardBody as well, and the About panel then drew its
   header's border inside the card's -- two boxes where the design has one.
   ~= matches a whole class token, so only the card itself is named. The same
   family trap the PluginHeader rules carry a comment about. */
[class~="bui-Link"] {
  color: hsl(var(--sc-primary));
}
/* The API explorer's title sits on a different gutter from its own table.
   Its page is <HeaderPage> + <Content>, while every other native page is
   <Header> + <Container>: the header's slots ARE bui Containers
   (max-width: 120rem; margin-inline: auto; padding-inline: 20px), and
   BackstageContent is a full-width article padded 24px. So the title is 4px
   left of the table it heads, and once the content column passes 120rem the
   header centres while the table does not and the gap becomes hundreds of
   pixels. Squaring the header's containers with Content is the whole fix; the
   class is route-scoped because no other page pairs the two. Bounded by the
   breakpoint Content itself uses — below it Content drops to 16px and the two
   already agree. */
@media (min-width: 600px) {
  .sc-route-api-docs [class*="bui-HeaderTop"],
  .sc-route-api-docs [class*="bui-HeaderContent"],
  .sc-route-api-docs [class*="bui-HeaderBottom"] {
    max-width: none; margin-inline: 0; padding-inline: 24px; }
}
/* Shared heading and body roles for Pluto and native Backstage surfaces. */
.sc h1, [class*="MuiTypography-h1"] {
  font-size: var(--sc-type-page-size);
  line-height: var(--sc-type-page-line);
  font-weight: var(--sc-font-weight-bold);
}
.sc h2, [class*="MuiTypography-h2"] {
  font-size: var(--sc-type-section-size);
  line-height: var(--sc-type-section-line);
  font-weight: var(--sc-font-weight-strong);
}
.sc h3, [class*="MuiTypography-h3"], [class*="MuiCardHeader-title"] {
  font-size: var(--sc-type-component-size);
  line-height: var(--sc-type-component-line);
  font-weight: var(--sc-font-weight-strong);
}
.sc h4, [class*="MuiTypography-h4"] {
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  font-weight: var(--sc-font-weight-semibold);
}
.sc h5, .sc h6, [class*="MuiTypography-h5"], [class*="MuiTypography-h6"] {
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
  font-weight: var(--sc-font-weight-semibold);
}
body, .sc-body { font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); }
code, pre, .sc-mono { font-family: var(--sc-font-mono); }
/* Backstage card and page header roles are set in theme.tsx. */
.MuiDialogTitle-root {
  padding: 20px 24px 16px !important;
  font-size: var(--sc-type-section-size) !important;
  line-height: var(--sc-type-section-line) !important;
  font-weight: var(--sc-font-weight-strong) !important;
}
.MuiDialogTitle-root :is([class*="MuiTypography-h1"], [class*="MuiTypography-h6"]) {
  font-size: var(--sc-type-section-size) !important;
  line-height: var(--sc-type-section-line) !important;
  font-weight: var(--sc-font-weight-strong) !important;
  color: hsl(var(--sc-fg));
}

/* Native buttons get the same press as ours: the shadow collapses and the
   button moves into the space it occupied.

   Element-qualified on purpose: bui renders a bui-ButtonContent span *inside*
   bui-Button, and a bare [class*="bui-Button"] matches both, drawing the border
   and shadow twice — the inner box. */
[class*="MuiButton-root"], button[class*="bui-Button"], a[class*="bui-Button"] {
  border-radius: var(--sc-radius-sm) !important;
  border: var(--sc-border-w) solid hsl(var(--sc-fg) / .8) !important;
  box-shadow: var(--sc-shadow) !important;
  transition: none !important;
}
/* Pressing highlights; it does not move anything. The arcade press-down was a
   2px translate, which shifted the button out from under the pointer, fought
   the filter-based glows the mode potions paint, and left anything anchored to
   the button a frame behind. An inset wash reads as pressed without moving a
   pixel. */
[class*="MuiButton-root"]:active:not(.Mui-disabled),
button[class*="bui-Button"]:active, a[class*="bui-Button"]:active {
  transform: none;
  box-shadow: inset 0 0 0 2em hsl(var(--sc-fg) / .14) !important;
}
/* Shared sizing for Pluto, Material UI and Backstage UI actions. */
.sc-btn, [class*="MuiButton-root"], button[class*="bui-Button"]:not([class*="bui-ButtonIcon"]), a[class*="bui-Button"] {
  min-height: var(--sc-button-height);
  min-width: 0;
  height: auto;
  padding: 4px 16px;
  font-size: var(--sc-type-control-size);
  font-weight: var(--sc-font-weight-semibold);
  line-height: var(--sc-type-control-line);
}
/* The min-height above makes bui buttons taller than their label, and a
   ButtonLink (an <a>) does not centre its content on its own: the label sat
   at the top with the spare height all below it. */
button[class*="bui-Button"], a[class*="bui-Button"] {
  align-items: center;
  justify-content: center;
}
.sc-btn.sc-btn-sm, [class*="MuiButton-root"][class*="MuiButton-sizeSmall"],
button[class*="bui-Button"]:not([class*="bui-ButtonIcon"])[data-size="small"],
a[class*="bui-Button"][data-size="small"] {
  min-height: var(--sc-button-compact-height);
  padding: 2px 8px;
  font-size: var(--sc-type-control-size);
}
:is(button, a)[class*="bui-Button"] [class*="bui-ButtonContent"],
a[class*="bui-ButtonLink"] [class*="bui-ButtonLinkContent"] {
  font-size: inherit;
}
[class*="MuiButton-text"], [class*="MuiButton-textPrimary"] {
  border: var(--sc-border-w) solid hsl(var(--sc-border)) !important;
  background: hsl(var(--sc-card)) !important;
  box-shadow: 0 1px 2px hsl(var(--sc-fg) / .08) !important;
}
[class*="MuiButton-text"]:hover, [class*="MuiButton-textPrimary"]:hover {
  border-color: hsl(var(--sc-primary) / .7) !important;
  background: hsl(var(--sc-accent)) !important;
}
[class*="MuiIconButton-root"]:not(:is([class*="MuiSwitch-switchBase"], [class*="MuiCheckbox-root"], [class*="MuiRadio-root"])) {
  border: var(--sc-border-w) solid hsl(var(--sc-border)) !important;
  border-radius: var(--sc-radius-sm) !important;
  background: hsl(var(--sc-card)) !important;
  box-shadow: 0 1px 2px hsl(var(--sc-fg) / .06) !important;
}
[class*="MuiIconButton-root"]:hover {
  border-color: hsl(var(--sc-primary) / .7) !important;
  background: hsl(var(--sc-accent)) !important;
}
:is([class*="MuiIconButton-root"]:not(:is([class*="MuiSwitch-switchBase"], [class*="MuiCheckbox-root"], [class*="MuiRadio-root"])), button[class*="bui-ButtonIcon"]) {
  width: var(--sc-button-compact-height);
  height: var(--sc-button-compact-height);
  min-width: var(--sc-button-compact-height);
  min-height: var(--sc-button-compact-height);
  flex-shrink: 0;
  padding: 0;
}
:is([class*="MuiIconButton-root"]:not(:is([class*="MuiSwitch-switchBase"], [class*="MuiCheckbox-root"], [class*="MuiRadio-root"])), button[class*="bui-ButtonIcon"]) svg {
  width: var(--sc-button-icon-size);
  height: var(--sc-button-icon-size);
  font-size: var(--sc-button-icon-size);
}
[class*="bui-HeaderControls"], .MuiDialogActions-root {
  gap: var(--sc-button-gap);
}
.MuiDialogActions-root {
  padding: 16px 24px !important;
}
.MuiDialogActions-root > :not(:first-child) {
  margin-inline-start: 0;
}
[class*="MuiToolbar-root"]:has(.MuiInputAdornment-positionEnd [class*="MuiIconButton-root"]),
.MuiTablePagination-root .MuiTablePagination-toolbar {
  padding-block: 12px;
  padding-inline: clamp(12px, 2vw, 24px);
}
.MuiTablePagination-root div:has(> span > [class*="MuiIconButton-root"]),
.MuiTablePagination-root .MuiTablePagination-actions {
  align-items: center;
  column-gap: var(--sc-button-gap);
}
.MuiTablePagination-root .MuiTablePagination-actions {
  display: flex;
}
:is(.sc-route-catalog, .sc-route-template-catalog, .sc-route-task) .MuiAutocomplete-endAdornment {
  display: flex;
  align-items: center;
  column-gap: var(--sc-space-2);
  top: 50%;
  inset-inline-start: auto !important;
  inset-inline-end: var(--sc-space-2) !important;
  transform: translateY(-50%);
}
:is(.sc-route-catalog, .sc-route-template-catalog, .sc-route-task) .MuiAutocomplete-endAdornment button[class*="MuiIconButton-root"] {
  margin-inline: 0;
}
:is(.sc-route-catalog, .sc-route-template-catalog, .sc-route-task) .MuiAutocomplete-root:is(.MuiAutocomplete-hasClearIcon, .MuiAutocomplete-hasPopupIcon) .MuiAutocomplete-inputRoot {
  min-height: 48px;
  padding-inline-end: 52px;
}
:is(.sc-route-catalog, .sc-route-template-catalog, .sc-route-task) .MuiAutocomplete-root.MuiAutocomplete-hasClearIcon.MuiAutocomplete-hasPopupIcon .MuiAutocomplete-inputRoot {
  padding-inline-end: 94px;
}
.sc-route-catalog label:has(.MuiAutocomplete-root) {
  display: block;
}
.sc-route-catalog label:has(.MuiAutocomplete-root) > span {
  inset-inline-start: 0;
  inset-inline-end: auto;
}
.sc-route-catalog .MuiFormControl-root:has(> .MuiInputBase-root > .MuiSelect-select) > .MuiInputLabel-root {
  inset-inline-start: var(--sc-space-1);
  inset-inline-end: auto;
}
[class*="MuiToolbar-root"] .MuiInputBase-root:has(.MuiInputAdornment-positionEnd [class*="MuiIconButton-root"]) {
  min-height: 48px;
  padding-inline-end: 12px;
}
.MuiTableBody-root [class*="MuiIconButton-root"] + [class*="MuiIconButton-root"] {
  margin-inline-start: 10px;
}
.sc-route-catalog .MuiChip-deleteIcon {
  font-size: var(--sc-type-body-size);
}
/* Never a border or shadow on the inner content span. */
[class*="bui-ButtonContent"], span[class*="bui-ButtonIcon"] {
  border: none !important;
  box-shadow: none !important;
}
.MuiChip-root {
  border: var(--sc-border-w) solid hsl(var(--sc-border)) !important;
  border-radius: var(--sc-radius-sm) !important;
  /* The cap and ellipsis stay whatever the face: a long tag should be cut off
     rather than allowed to escape its column. The 11px that used to sit here
     was width compensation for the old, wider face and is no longer needed —
     the native 13px now renders narrower than that 11px override did. */
  max-width: 100%;
}
.MuiChip-label { overflow: hidden; text-overflow: ellipsis; }
[class*="MuiOutlinedInput-notchedOutline"] { border-width: var(--sc-border-w) !important; }
.MuiTableCell-head { color: hsl(var(--sc-muted-fg)) !important; }
/* Three components that had no rule at all and so rendered MUI's own defaults
   wherever a plugin uses them — visible on the TechDocs routes, which is also
   where the class arrives counter-suffixed. */
/* A toolbar is a strip of chrome, not a surface, so it takes the ink and
   inherits the ground. It named --sc-card here, which is right only when it
   happens to sit in a card: the scaffolder's filter toolbar sits directly on
   the page, so on every mode whose page is not white it painted a white slab
   around the search field. Invisible in the modes whose bg IS white, which is
   why it read as a Flying Papers bug rather than a general one.
   The same mistake the field grounds had — naming a surface on something that
   is not one. */
[class*="MuiToolbar-root"] {
  background-color: transparent;
  color: hsl(var(--sc-fg));
}
[class*="MuiDivider-root"] {
  background-color: hsl(var(--sc-border));
  border-color: hsl(var(--sc-border));
}
/* v4's slider paints rail, track and thumb from the root's own colour, so one
   declaration covers all three rather than three slot selectors. */
[class*="MuiSlider-root"], [class*="MuiSlider-colorPrimary"] {
  color: hsl(var(--sc-primary));
}
/* Inputs, select triggers, option rows, and labels use the shared control role. */
.MuiInputLabel-root {
  font-size: var(--sc-type-control-size) !important;
  line-height: var(--sc-type-control-line) !important;
  font-weight: var(--sc-font-weight-medium) !important;
}
.MuiInputBase-input, .MuiSelect-select, .MuiMenuItem-root {
  font-size: var(--sc-type-control-size) !important;
  line-height: var(--sc-type-control-line) !important;
}
.MuiMenuItem-root { min-height: var(--sc-button-height); }
.MuiInputBase-root:has(> .MuiSelect-select) {
  min-height: var(--sc-button-height);
  height: auto;
  box-sizing: border-box;
}
.MuiSelect-select { padding-block: 8px !important; padding-inline: 10px 36px !important; }
/* Backstage's own select draws its border on this box: without border-box it
   comes to 24 + 16 + 2 = 42px instead of the 40px control height. */
.MuiSelect-select.MuiInputBase-input:not(.MuiOutlinedInput-input) { box-sizing: border-box !important; height: var(--sc-button-height); padding-block: 7px !important; }
.MuiSelect-icon,
.MuiInputBase-root:has(> .MuiSelect-select) > svg {
  inset-inline-start: auto !important;
  inset-inline-end: var(--sc-space-2) !important;
  width: var(--sc-button-icon-size);
  height: var(--sc-button-icon-size);
  color: hsl(var(--sc-muted-fg));
}
[class*="bui-SelectTrigger"], [class*="bui-SelectSearch"],
[class*="bui-SelectItem"] {
  font-family: var(--sc-font-ui) !important;
  font-size: var(--sc-type-control-size) !important;
  line-height: var(--sc-type-control-line) !important;
}
[class*="bui-SelectTrigger"] {
  min-height: var(--sc-button-height);
  border: var(--sc-border-w) solid hsl(var(--sc-input)) !important;
  border-radius: var(--sc-radius-sm) !important;
  background: hsl(var(--sc-card)) !important;
  color: hsl(var(--sc-fg)) !important;
  box-shadow: var(--sc-button-secondary-shadow);
}
[class*="bui-SelectTrigger"]:focus-visible {
  outline: 2px solid hsl(var(--sc-ring)) !important;
  outline-offset: 2px;
}
[class*="bui-SelectPopover"] {
  border: var(--sc-border-w) solid hsl(var(--sc-border)) !important;
  border-radius: var(--sc-radius) !important;
  background: hsl(var(--sc-card)) !important;
  color: hsl(var(--sc-fg)) !important;
  box-shadow: var(--sc-shadow) !important;
}
[class*="bui-SelectItem"] { min-height: var(--sc-button-height); color: hsl(var(--sc-fg)) !important; }
[class*="bui-SelectItem"][data-focused] { background: hsl(var(--sc-accent)) !important; }
/* Give the language label and its custom chevron separate space. */
.sc-route-settings .MuiListItemSecondaryAction-root .MuiInputBase-root > .MuiSelect-select {
  min-inline-size: 100px;
  padding-block: 8px;
  padding-inline: 10px 38px;
}
.sc-route-settings .MuiListItemSecondaryAction-root .MuiInputBase-root:has(> .MuiSelect-select) > .MuiSvgIcon-root {
  right: auto;
  inset-inline-end: 12px;
  font-size: var(--sc-type-component-size);
}
/* The switch thumb travels inside a fixed track. Remove the icon-button frame from its moving base. */
.sc-route-settings .MuiSwitch-root:has(input[name="pin"]) [class*="MuiSwitch-switchBase"] {
  min-width: 0;
  min-height: 0;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
}
.sc-route-settings .MuiListItemSecondaryAction-root:has(input[name="pin"]) {
  right: auto;
  inset-inline-end: 20px;
}
.sc-user-settings .MuiListItem-root {
  min-width: 0;
  min-height: 56px;
  padding-block: 12px;
  padding-inline: 0;
  gap: 16px;
}
.sc-user-settings .MuiListItemText-root { min-width: 0; margin-block: 0; }
.sc-user-settings .MuiListItemText-primary {
  font-size: var(--sc-type-component-size) !important;
  line-height: var(--sc-type-component-line) !important;
  font-weight: var(--sc-font-weight-strong) !important;
  color: hsl(var(--sc-fg));
}
.sc-user-settings .MuiListItemText-secondary {
  font-size: var(--sc-type-control-size) !important;
  line-height: var(--sc-type-control-line) !important;
  color: hsl(var(--sc-muted-fg));
}
.sc-user-settings .MuiListItemSecondaryAction-root { padding-inline-start: 16px; }
.sc-user-settings .MuiToggleButtonGroup-root { margin-inline-start: auto !important; }
/* The Profile card on /settings is MUI's default #bdbdbd circle. Clean class:
   /settings is not one of the three counter-suffixed routes. */
.MuiAvatar-root {
  background-color: hsl(var(--sc-accent));
  color: hsl(var(--sc-accent-fg));
  border: var(--sc-border-w) solid hsl(var(--sc-border));
}
/* No table-body override: the old face needed one because dense cells hit
   Backstage's word-break and snapped mid-word, but the native 14px in the body
   Sans measures narrower than the 12px this used to force, so the pressure the
   rule relieved is gone. */
/* Focus is a hard offset outline everywhere, never a glow. */
[class*="MuiButton-root"]:focus-visible, .MuiTab-root:focus-visible,
[class*="MuiIconButton-root"]:focus-visible, [class*="bui-Button"]:focus-visible {
  outline: 2px solid hsl(var(--sc-ring)) !important;
  outline-offset: 2px;
}

/* accent — buttons, links, tabs, selection (all follow the picker) */
[class*="MuiButton-root"] { box-shadow: var(--sc-shadow) !important; }
[class*="MuiButton-containedPrimary"] { background-color: hsl(var(--sc-primary)) !important; color: hsl(var(--sc-primary-fg)) !important; }
[class*="MuiButton-outlinedPrimary"], [class*="MuiButton-textPrimary"] { color: hsl(var(--sc-primary)) !important; }
[class*="MuiLink-root"], a[class*="MuiTypography-colorPrimary"], [class*="MuiTypography-colorPrimary"] { color: hsl(var(--sc-primary)) !important; }
.MuiTabs-indicator { background-color: hsl(var(--sc-primary)) !important; }
.MuiTab-root { text-transform: none !important; font-weight: var(--sc-font-weight-semibold) !important; }
.MuiTab-textColorPrimary.Mui-selected, .Mui-selected { color: hsl(var(--sc-primary)) !important; }
/* A selected *row* is not a selected tab. The bare .Mui-selected above paints
   the accent on anything MUI marks selected, and MUI also gives such a row its
   own grey fill — so the catalog's picked filter ended up accent-on-grey, which
   measured 2.75:1 in the worst dark register and under 4.5 in six modes. A
   row states its selection with the accent *surface* and takes the ink that
   surface is measured against; contrast.test.ts pins accentFg against accent
   for every mode, so this pairing cannot drift. */
.MuiListItem-root.Mui-selected,
.MuiMenuItem-root.Mui-selected {
  background-color: hsl(var(--sc-accent)) !important;
}
.MuiListItem-root.Mui-selected,
.MuiListItem-root.Mui-selected .MuiTypography-root,
.MuiMenuItem-root.Mui-selected,
.MuiMenuItem-root.Mui-selected .MuiTypography-root {
  color: hsl(var(--sc-accent-fg)) !important;
}
/* MUI's unselected toggle label is rgba(0,0,0,.38), which is its own idea of a
   muted ink and has no relationship to ours: on the settings page it measured
   2.66:1 against the card in claude light and was reported as unreadable. The
   selected one takes the accent surface for the same reason the row above
   does. */
.MuiToggleButton-root {
  min-height: var(--sc-button-compact-height);
  /* !important: MUI's own 11px padding otherwise wins, making it 42px. */
  padding: 2px 8px !important;
  border: var(--sc-border-w) solid hsl(var(--sc-border)) !important;
  border-radius: var(--sc-radius-sm) !important;
  background: hsl(var(--sc-card)) !important;
  color: hsl(var(--sc-fg)) !important;
  font-size: var(--sc-type-control-size) !important;
  line-height: var(--sc-type-control-line) !important;
  font-weight: var(--sc-font-weight-semibold) !important;
  text-transform: none !important;
  box-shadow: var(--sc-button-secondary-shadow) !important;
}
/* The theme choices carry a 31px icon, so they take the default height. */
.sc-user-settings .MuiToggleButton-root { min-height: var(--sc-button-height); }
.MuiToggleButtonGroup-root { display: inline-flex; flex-wrap: wrap; gap: 8px; border: 0; margin: 0 !important; }
.MuiToggleButton-root:hover { background: hsl(var(--sc-accent)) !important; }
.MuiToggleButton-root:focus-visible {
  outline: 2px solid hsl(var(--sc-ring)) !important;
  outline-offset: 2px;
  z-index: var(--sc-z-elevated);
}
.MuiToggleButton-root.Mui-selected,
.MuiToggleButton-root.MuiToggleButton-selected {
  background-color: hsl(var(--sc-primary)) !important;
  border-color: hsl(var(--sc-primary)) !important;
  color: hsl(var(--sc-primary-fg)) !important;
  box-shadow: var(--sc-button-shadow) !important;
}
.MuiToggleButton-root.Mui-selected:hover,
.MuiToggleButton-root.MuiToggleButton-selected:hover { background-color: hsl(var(--sc-primary) / .9) !important; }
.MuiSwitch-colorPrimary.Mui-checked { color: hsl(var(--sc-primary)) !important; }
/* The default keyboard ring for anything focusable that has no rule of its own:
   the design system's 2px ring with 2px offset instead of the browser's.
   :where() keeps it at zero specificity, so every component rule still wins. */
:where(a, button, summary, input, select, textarea, [tabindex], [role="button"], [role="tab"], .sc-table-wrap, .MuiStepper-root):focus-visible {
  outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
/* Keyboard focus on MUI Select and Switch: the select is a focusable div and
   the switch's real input is invisible, so neither shows a ring by default. */
.MuiSelect-select:focus-visible,
.MuiSwitch-switchBase.Mui-focusVisible { outline: 2px solid hsl(var(--sc-ring)) !important; outline-offset: 2px; }
.MuiCheckbox-colorPrimary.Mui-checked, .MuiRadio-colorPrimary.Mui-checked { color: hsl(var(--sc-primary)) !important; }
.MuiChip-root { border-radius: var(--sc-radius) !important; }
/* ===== Graphs =====
   All three graphs are ours and drawn with React Flow, whose class names are
   literal and so survive a production build. Backstage's own SVG graph is no
   longer rendered: its selectors named generated class names, which production
   mangles to jss<n>, so they were dead in every deployed release while working
   perfectly on the dev server. */
/* The app visualizer draws Backstage's SVG graph, which is a different feature
   from the catalog graph and still exists. Its id is stable, so it can be
   reached without naming any generated class.
   The tree it draws is NOT the DependencyGraph default node: the plugin passes
   its own renderNode, which bypasses the four BackstageDependencyGraph*
   overrides in theme.tsx and hardcodes #90caf9, #9e9e9e, #2196f3, #757575 and
   #000000. Those are React props on "rect" and "text", so they render as SVG
   presentation attributes — bottom of the cascade, specificity 0 — and a plain
   author rule beats them without !important. The plugin distinguishes its two
   node kinds only by corner radius (rx=0 an extension node, rx=20 a group), so
   that is what these read. Scoped by the svg's own id, DEPENDENCY_GRAPH_SVG in
   core-components: nothing else in this app carries it, and our three graphs
   are React Flow.
   The canvas moves off the hardcoded near-black it used to share with the
   catalog graph: with the nodes now on the mode's card it would be the last
   thing on the page not following the potion, and in light mode it read as
   broken. The starfield stays where it was designed to live, on the React Flow
   canvas below. */
#dependency-graph {
  background-color: hsl(var(--sc-bg));
  border-radius: var(--sc-radius);
}
#dependency-graph rect[rx="0"] {
  fill: hsl(var(--sc-card));
  stroke: hsl(var(--sc-border));
}
#dependency-graph rect[rx="20"] {
  fill: hsl(var(--sc-muted));
  stroke: hsl(var(--sc-border));
}
/* The label is the rect's next sibling inside the node's own g, so this cannot
   reach an edge label, which theme.tsx already owns. */
#dependency-graph rect + text { fill: hsl(var(--sc-card-fg)); }
/* The visualizer's Detailed tab keeps its own hues on purpose. getOutputColor
   assigns a distinct colour per output type (reactElement, routePath, routeRef,
   apiFactory, plus a rotating palette) and computes its own text contrast: that
   is categorical data encoding, the same exception the experience bar's status
   colours take. Flattening the chips to one token destroys the legend, so no
   rules are added for them. */

/* ===== Catalog graph (our React Flow one) ===== */
.sc-graph-layout { display: grid; grid-template-columns: 280px 1fr; gap: 16px;
  align-items: start; min-width: 0; }
@media (max-width: 900px) { .sc-graph-layout { grid-template-columns: 1fr; } }
/* The node text colour, not a page token: this sits on .sc-graph-canvas, which
   is pinned to the starfield and is deliberately dark in BOTH registers. Read
   through --sc-muted-fg it measured 2.96:1 in light — an AA failure that only
   existed because a page token was used on a surface that ignores the page. */
.sc-graph-empty { display: flex; align-items: center; justify-content: center;
  height: 100%; min-height: 320px; padding: 24px; text-align: center;
  color: #e7e7ef; font-size: var(--sc-type-control-size); }
/* Nodes: the dark surface everywhere, the accent only on the rooted one. A
   graph where every node looks the same is a graph where re-rooting appears to
   do nothing, which is exactly how the built-in one failed. */
.react-flow__node.sc-graph-node { background: #17171f; color: #e7e7ef;
  border: var(--sc-border-w) solid #32303e; border-radius: var(--sc-radius);
  font-size: var(--sc-type-support-size); font-weight: var(--sc-font-weight-medium); display: flex; align-items: center;
  justify-content: center; padding: 0 8px; text-align: center; }
.react-flow__node.sc-graph-node.root { background: hsl(var(--sc-primary) / .22);
  border-color: hsl(var(--sc-primary)); }
.react-flow__edge-path { stroke: rgba(255,255,255,.24) !important; }
.react-flow__edge-text { font-size: var(--sc-type-support-size); }
/* React Flow paints a white rect behind every edge label, which is a bright
   block on a near-black canvas. Match it to the space colour instead. */
.react-flow__edge-textbg { fill: #05050c !important; }
/* React Flow's own stylesheet is bundled and can load after ours, so these
   need !important to win rather than depending on injection order. */
.react-flow__edge-text { fill: #b9b9c6 !important; }

/* The canvas wrapper carries the space colour. It sits BELOW react-flow's
   background svg, which is what makes the stars visible — see the note on the
   .react-flow rule below. */
.sc-graph-canvas { background: ${
  STARFIELD.bg
}; border-radius: var(--sc-radius); }
/* Transparent, NOT the space colour. React Flow renders its dot pattern into an
   svg with z-index:-1, which paints behind its parent's own background — so an
   opaque colour here hid the stars completely (the old grey ones too). The
   colour goes on the wrapper element instead, which sits below that svg. */
.react-flow, .react-flow__renderer, .react-flow__pane { background: transparent !important; }
.react-flow__node { border-radius: var(--sc-radius) !important; }
/* A graph node's text belongs to the node, not to the page.
   The canvas is the dark starfield in BOTH themes, and every node sets its own
   light text — but the .sc descendant rule above assigns a colour to every
   descendant, and
   a direct rule beats inheritance. So any element inside a node label (a span
   wrapping a line, a tooltip host, anything added later) silently took the
   page's foreground, which in light mode is dark text on the dark node.
   Scoped here rather than on each label because the fix has to survive the
   next person nesting one more element — it has already regressed once. Equal
   specificity to that rule, so this wins by sitting after it. */
.react-flow__node * { color: inherit; }
.sc-graph-canvas .sc-workflow-node-log-button {
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  line-height: inherit;
}
.sc-graph-canvas .react-flow__node.sc-workflow-failed-node:hover,
.sc-graph-canvas .react-flow__node.sc-workflow-failed-node:has(:focus-visible) {
  box-shadow: 0 0 0 2px hsl(var(--sc-destructive) / .4);
}
.MuiTooltip-tooltip.sc-workflow-node-tooltip {
  border: 1px solid #45506a;
  border-radius: 6px;
  background: #1b222d;
  color: #edf2f8;
  overflow-wrap: anywhere;
}
.react-flow__controls { box-shadow: none !important; }
/* Graph controls on the compact button height (48px on coarse pointers). */
.react-flow__controls-button { width: var(--sc-button-compact-height) !important; height: var(--sc-button-compact-height) !important; }
.react-flow__controls button { background: #17171f !important; border-color: #32303e !important; }
.react-flow__controls button svg, .react-flow__controls-button svg { fill: #e7e7ef !important; }
.react-flow__attribution { display: none !important; }
/* [flare] React Flow marches its animated edges with a linear dashdraw. It is
   third-party motion, but it is visible motion, and smooth interpolation is
   the one thing this design does not do. Stepped here, and removed entirely
   under reduced motion by the block below. */
.react-flow__edge.animated path,
.react-flow__edge-path { animation-timing-function: steps(8) !important; }


/* flatten the gradient card headers (template / entity cards).
   The template card header is pixel art rather than a flat wash: four hard
   bands of the picked accent, dithered at each seam with a checkerboard, so it
   reads as an 8-bit sky. Every colour derives from --sc-primary, so the motif
   changes with the swatch. */
/* Selector note for every card-header rule below: Material-UI keeps a
   makeStyles name in the generated class only OUTSIDE production, so
   [class*="ItemCardHeader"] matched nothing in a built image while working
   perfectly on the dev server. Only Mui-prefixed classes survive, and the
   header is reliably the card's first element child. .sc-route-create scopes
   it to the templates page, because .MuiCard-root alone is every card in the
   app. This positional cycling cannot move into theme styleOverrides — nth-child
   is not expressible there. */
/* The template's NAME, and only the name.
   ItemCardHeader renders subtitle (the type) before title (the name), so the
   type led every card. It gives them stable tags rather than classes —
   subtitle is component="h3" and title is component="h4" — which is what makes
   this orderable without naming a class a production build would discard.
   The type is dropped outright: it repeats what the template's own copy
   already says and it was reading as the card's headline. */
/* The header is one wrapping row, not a column: the name reads top left and the
   two actions sit top right on the same line, which is the arrangement a card
   grid is scanned in. Wrapping is what makes it safe — a name too long to share
   the line lets the title box shrink and its text run onto a second line rather
   than sliding under the buttons or being clipped. Anything else the header
   renders is forced onto its own full-width row below by the catch-all. */
.sc-route-create [class*="MuiCard-root"] > .MuiBox-root:first-child {
  display: flex;
  flex-flow: row wrap;
  align-items: flex-start;
  column-gap: 8px;
}
.sc-route-create [class*="MuiCard-root"] > .MuiBox-root:first-child > * { order: 3; flex: 0 0 100%; }
.sc-route-create [class*="MuiCard-root"] > .MuiBox-root:first-child > h4 {
  order: 1;
  /* The name IS the card. It arrived at the header's inherited size, which read
     as a caption on a card whose whole job is to be picked from a grid. */
  font-size: var(--sc-type-component-size) !important;
  font-weight: var(--sc-font-weight-strong) !important;
  line-height: var(--sc-type-component-line) !important;
  letter-spacing: normal;
  color: hsl(0 0% 100%) !important;
  /* No plate at all now — the darkening is a shadow cast by the letters.

     The plate existed because white over the generated header scene measures as
     low as 1.27:1 on the bright art, and something has to carry that. A filled
     box is the blunt way to do it; an outline is the pixel way, and this is a
     pixel interface. Eight hard offsets at 1-2px wrap every glyph in the same
     near-black the plate used to be, and a 3px offset behind them reads as the
     drop shadow. No blur anywhere: a soft halo would be the one out-of-language
     thing on the card.

     Solved for the worst case rather than the average one. The sun scene is the
     brightest ground a title lands on, and white over it is the 1.27:1 measured
     above. With the outline, the glyph edge always meets near-black first, so
     what the reader resolves is white against the shadow — not white against
     whatever the scene happens to paint underneath.

     Set flush left, sharing the top line with the action icons on the right.
     22px is pinned by styles.test.ts. */
  text-shadow:
    1px 1px 0 hsl(240 12% 6% / .95),
    -1px 1px 0 hsl(240 12% 6% / .95),
    1px -1px 0 hsl(240 12% 6% / .95),
    -1px -1px 0 hsl(240 12% 6% / .95),
    2px 0 0 hsl(240 12% 6% / .95),
    -2px 0 0 hsl(240 12% 6% / .95),
    0 2px 0 hsl(240 12% 6% / .95),
    0 -2px 0 hsl(240 12% 6% / .95),
    3px 3px 0 hsl(240 12% 6% / .8);
  margin: 0;
  /* flex-basis 0, NOT auto. This is the whole fix, and the reason a previous
     attempt at it did nothing.

     A wrapping flex container decides its lines from each item's *hypothetical
     main size*, and for flex-basis: auto that is the item's max-content
     width — the title as one unwrapped line. A long name therefore filled the
     row on its own and the actions were pushed to a second line before any
     shrinking was considered. overflow-wrap cannot help: it lowers
     min-content, which governs how far an item may shrink once it is already
     on the line, not which line it lands on.

     With basis 0 the title's hypothetical size is 0, so it always shares the
     row; flex-grow then hands it whatever the actions leave. Measured in
     Chromium at a 320px card with a 52-char name: basis auto put the actions
     at y=63, basis 0 keeps them at y=10 beside a 260px title.

     min-width: 0 and overflow-wrap: anywhere stay for the remaining case — a
     single unbreakable token longer than the space the actions leave. The
     container keeps wrap: the catch-all that forces every other header child
     onto its own full-width row depends on it. */
  flex: 1 1 0;
  min-width: 0;
  text-align: start;
  overflow-wrap: anywhere;
}
/* The h3 holds ONE child, CardHeader's subtitleWrapper, and that wrapper holds
   two: the type text, then the detail + favourite buttons. Only the type text
   is unwanted, so the rule has to reach two levels down — hiding the h3, or
   hiding the wrapper, takes the buttons with it and removes the only route
   from a card to its Template entity. Both have been shipped by mistake.
   The row never shrinks and never wraps: margin-left auto pushes it to the
   card's right edge, and the title beside it is the flexible one. An icon that
   reflowed under a long name would move every time a template was renamed. */
.sc-route-create [class*="MuiCard-root"] > .MuiBox-root:first-child > h3 {
  order: 2;
  flex: 0 0 auto;
  margin: 0 0 0 auto;
  line-height: var(--sc-type-component-line);
}
.sc-route-create [class*="MuiCard-root"] > .MuiBox-root:first-child > h3 > div > div:first-child { display: none; }

.sc-route-create [class*="MuiCard-root"] > .MuiBox-root:first-child {
  /* Ancient Greek, drawn entirely with hard colour stops.

     The dominant motif is a meander — the Greek key — running the full width as
     a frieze: two rails with alternating teeth between them, which is the
     pattern reduced to what still reads at this size. A colonnade was tried
     first and failed: at the 12px the header allows, columns read as sprocket
     holes rather than marble. Above the frieze sits a stepped pediment, the
     temple roof from the platform mark, drawn as four stacked bars.

     Every colour derives from --sc-primary and --sc-primary-fg, so the scene
     re-paints when the picker changes. */
  background-color: hsl(var(--sc-primary)) !important;
  background-image:
    /* pediment: four stacked bars, widening downward — a stepped triangle */
    linear-gradient(hsl(var(--sc-primary-fg) / .82) 0 0),
    linear-gradient(hsl(var(--sc-primary-fg) / .82) 0 0),
    linear-gradient(hsl(var(--sc-primary-fg) / .82) 0 0),
    linear-gradient(hsl(var(--sc-primary-fg) / .82) 0 0),
    /* meander frieze: top rail, bottom rail, and the teeth that join them */
    linear-gradient(hsl(var(--sc-primary-fg) / .85) 0 0),
    linear-gradient(hsl(var(--sc-primary-fg) / .85) 0 0),
    repeating-linear-gradient(90deg,
      hsl(var(--sc-primary-fg) / .85) 0 4px, transparent 4px 24px),
    repeating-linear-gradient(90deg,
      transparent 0 12px, hsl(var(--sc-primary-fg) / .85) 12px 16px, transparent 16px 24px),
    /* dither over the sky */
    repeating-conic-gradient(
      hsl(var(--sc-primary-fg) / .12) 0% 25%, transparent 0% 50%),
    /* sky: hard bands, lightest at the top */
    linear-gradient(180deg,
      hsl(var(--sc-primary) / .5) 0 40%,
      hsl(var(--sc-primary) / .74) 40% 66%,
      hsl(var(--sc-primary) / .92) 66% 86%,
      hsl(var(--sc-primary) / 1) 86% 100%) !important;
  background-size:
    6px 3px, 18px 3px, 30px 3px, 42px 3px,
    100% 2px, 100% 2px, 100% 8px, 100% 8px,
    16px 16px,
    100% 100% !important;
  background-position:
    88% calc(100% - 26px), 88% calc(100% - 23px),
    88% calc(100% - 20px), 88% calc(100% - 17px),
    0 calc(100% - 14px), 0 calc(100% - 4px),
    0 calc(100% - 12px), 0 calc(100% - 12px),
    0 0,
    0 0 !important;
  background-repeat:
    no-repeat, no-repeat, no-repeat, no-repeat,
    repeat-x, repeat-x, repeat-x, repeat-x,
    repeat, no-repeat !important;
  color: hsl(var(--sc-primary-fg)) !important;
  border-bottom: var(--sc-border-w) solid hsl(var(--sc-fg) / .18) !important;
  image-rendering: pixelated;
}
/* [flare] Three scenes, not one. The built-in art only shows when no images are
   dropped into the branding folder, so it is the first impression on a fresh
   install — and it repeated identically down the whole grid.
   The sky, the dither and the meander frieze are shared, so the three read as
   one world; only the structure standing on the frieze changes. That structure
   is the same four rectangles in every scene, re-sized and re-placed, which is
   why this costs two rules rather than two more background stacks.
   Cards cycle 3n+1 / 3n+2 / 3n+3, the same way the supplied images cycle. */
.sc-route-create [class*="MuiCard-root"]:nth-child(3n + 2)
  > .MuiBox-root:first-child {
  /* The oracle flame: a taper, widest at its base. */
  background-size:
    4px 4px, 8px 4px, 12px 4px, 16px 4px,
    100% 2px, 100% 2px, 100% 8px, 100% 8px,
    16px 16px,
    100% 100% !important;
  background-position:
    86% calc(100% - 30px), 86% calc(100% - 26px),
    86% calc(100% - 22px), 86% calc(100% - 18px),
    0 calc(100% - 14px), 0 calc(100% - 4px),
    0 calc(100% - 12px), 0 calc(100% - 12px),
    0 0,
    0 0 !important;
}
.sc-route-create [class*="MuiCard-root"]:nth-child(3n + 3)
  > .MuiBox-root:first-child {
  /* The underworld gate: two posts under a lintel, with a step above it. */
  background-size:
    5px 16px, 5px 16px, 28px 4px, 18px 3px,
    100% 2px, 100% 2px, 100% 8px, 100% 8px,
    16px 16px,
    100% 100% !important;
  background-position:
    80% calc(100% - 14px), 94% calc(100% - 14px),
    87% calc(100% - 30px), 87% calc(100% - 33px),
    0 calc(100% - 14px), 0 calc(100% - 4px),
    0 calc(100% - 12px), 0 calc(100% - 12px),
    0 0,
    0 0 !important;
}
/* The title sits on art, so it needs its own contrast: a 1px outline in the
   opposite tone (dark behind light text, light behind dark) plus weight. The
   shade token flips with the scheme, alongside --sc-primary-fg. */
.sc-route-create [class*="MuiCard-root"] > .MuiBox-root:first-child,
.sc-route-create [class*="MuiCard-root"] > .MuiBox-root:first-child * {
  font-weight: var(--sc-font-weight-bold) !important;
  text-shadow:
    1px 0 0 hsl(var(--sc-primary-shade)),
    -1px 0 0 hsl(var(--sc-primary-shade)),
    0 1px 0 hsl(var(--sc-primary-shade)),
    0 -1px 0 hsl(var(--sc-primary-shade)),
    2px 2px 0 hsl(var(--sc-primary-shade) / .55);
}
.sc-route-create [class*="MuiCard-root"] > .MuiBox-root:first-child * { color: hsl(var(--sc-primary-fg)) !important; }
/* The template catalog is a working directory, not a row of equal cards.
   Make each category/action pair read as a clear section heading, then keep
   the operation/category/resource chips quiet enough that the card title and
   description remain the main scan path. All surfaces follow the active
   Pluto scheme, including the dark palette. */
.sc-route-create [data-testid="header-title"] {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  margin: 0 0 12px;
  padding: 10px 14px;
  border: 1px solid hsl(var(--sc-border));
  border-inline-start: 4px solid hsl(var(--sc-primary));
  border-radius: var(--sc-radius-sm);
  background: hsl(var(--sc-card));
  color: hsl(var(--sc-card-fg)) !important;
  font-size: var(--sc-type-component-size) !important;
  font-weight: var(--sc-font-weight-strong) !important;
  line-height: var(--sc-type-component-line) !important;
  letter-spacing: normal !important;
  text-wrap: balance;
}
.sc-route-create [data-testid="header-title"]::before {
  content: '';
  flex: 0 0 8px;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: hsl(var(--sc-primary));
}
.sc-route-create [data-testid="template-card-tags"] {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin: 0 !important;
}
.sc-route-create [data-testid="template-card-tags"] > [data-testid^="template-card-tag-item-"] {
  padding: 0 !important;
}
.sc-route-create [data-testid^="template-card-tag-item-"] [class*="MuiChip-root"] {
  min-height: 24px;
  height: auto;
  border: 1px solid hsl(var(--sc-border));
  border-radius: 6px;
  background: hsl(var(--sc-muted));
  box-shadow: none !important;
  color: hsl(var(--sc-muted-fg)) !important;
  font-size: var(--sc-type-support-size) !important;
  line-height: var(--sc-type-support-line) !important;
  font-weight: var(--sc-font-weight-semibold) !important;
}
.sc-route-create [data-testid^="template-card-tag-item-"] [class*="MuiChip-label"] {
  padding-inline: 8px;
  color: inherit !important;
}
.sc-route-create [data-testid="template-card-tag-item-create"] [class*="MuiChip-root"] {
  border-color: hsl(var(--sc-success) / .34);
  background: hsl(var(--sc-success) / .16);
  color: hsl(var(--sc-fg)) !important;
}
.sc-route-create [data-testid="template-card-tag-item-delete"] [class*="MuiChip-root"] {
  border-color: hsl(var(--sc-destructive) / .34);
  background: hsl(var(--sc-destructive) / .16);
  color: hsl(var(--sc-fg)) !important;
}
/* The built-in template list stays on its supported Backstage route, but uses
   the same compact, text-led scan pattern as Pluto's Request Catalog. This
   route class applies only to /create/templates; selected-template forms keep
   the larger request-form treatment above. */
.sc-route-template-catalog [class*="MuiBox-root"]:has(> [class*="MuiCard-root"]) {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  gap: 14px;
}
.sc-route-template-catalog [class*="MuiCard-root"] {
  display: flex;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius);
  background: hsl(var(--sc-card));
  color: hsl(var(--sc-card-fg));
  box-shadow: 0 1px 2px hsl(var(--sc-fg) / .04) !important;
}
.sc-route-template-catalog [class*="MuiCard-root"] > .MuiBox-root:first-child {
  display: flex;
  min-height: 0 !important;
  height: auto !important;
  flex-flow: row wrap;
  align-items: center;
  column-gap: 8px;
  padding: 12px 14px 6px !important;
  border: 0 !important;
  background: transparent !important;
  background-image: none !important;
  color: hsl(var(--sc-card-fg)) !important;
}
.sc-route-template-catalog [class*="MuiCard-root"] > .MuiBox-root:first-child > h4 {
  order: 1;
  flex: 1 1 0;
  min-width: 0;
  margin: 0;
  color: hsl(var(--sc-card-fg)) !important;
  font-size: var(--sc-type-body-size) !important;
  font-weight: var(--sc-font-weight-bold) !important;
  line-height: var(--sc-type-component-line) !important;
  letter-spacing: normal !important;
  text-shadow: none !important;
  overflow-wrap: anywhere;
}
.sc-route-template-catalog [class*="MuiCard-root"] > .MuiBox-root:first-child > h3 {
  order: 2;
  flex: 0 0 auto;
  margin: 0;
  margin-inline-start: auto;
  line-height: var(--sc-type-component-line);
}
.sc-route-template-catalog [class*="MuiCard-root"] > .MuiBox-root:first-child > h3 > div > div:first-child {
  display: none;
}
.sc-route-template-catalog [class*="MuiCard-root"] > .MuiBox-root:first-child > h3 > div > div:last-child [class*="MuiIconButton-root"] {
  border: 1px solid hsl(var(--sc-border)) !important;
  border-radius: var(--sc-radius-sm) !important;
  background: hsl(var(--sc-card)) !important;
  color: hsl(var(--sc-primary)) !important;
  box-shadow: 0 1px 3px hsl(var(--sc-fg) / .12) !important;
}
.sc-route-template-catalog [class*="MuiCard-root"] > .MuiBox-root:first-child > h3 > div > div:last-child [class*="MuiIconButton-root"]:hover {
  border-color: hsl(var(--sc-primary) / .75) !important;
  background: hsl(var(--sc-accent)) !important;
}
.sc-route-template-catalog [class*="MuiCard-root"] > .MuiBox-root:first-child > h3 > div > div:last-child [class*="MuiIconButton-root"] svg {
  color: hsl(var(--sc-primary)) !important;
}
.sc-route-template-catalog [class*="MuiCard-root"] > .MuiBox-root:first-child button:focus-visible,
.sc-route-template-catalog [data-testid="template-card-actions"] button:focus-visible {
  outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px;
}
.sc-route-template-catalog [data-testid="template-card-content"] {
  flex: 1 1 auto;
  padding: 4px 14px 8px !important;
}
.sc-route-template-catalog [data-testid="template-card-content-container"] {
  -webkit-line-clamp: 3 !important;
  color: hsl(var(--sc-muted-fg));
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
}
.sc-route-template-catalog [data-testid="template-card-separator--tags"] {
  background: hsl(var(--sc-border) / .45);
}
.sc-route-template-catalog [data-testid="template-card-tags"] {
  display: flex;
  width: 100% !important;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 !important;
}
.sc-route-template-catalog [data-testid^="template-card-tag-item-"] {
  padding: 0 !important;
}
.sc-route-template-catalog [data-testid^="template-card-tag-chip-"] {
  height: auto;
  min-height: 22px;
  border: 1px solid hsl(var(--sc-border));
  border-radius: 6px;
  background: hsl(var(--sc-muted));
  color: hsl(var(--sc-muted-fg));
  font-size: var(--sc-type-support-size);
  font-weight: var(--sc-font-weight-semibold);
}
.sc-route-template-catalog [data-testid="template-card-actions"] {
  flex: 0 0 auto !important;
  align-items: center !important;
  min-height: 40px;
  margin-top: auto;
  padding: 7px 14px 10px !important;
  border-top: 1px solid hsl(var(--sc-border) / .45);
}
.sc-route-template-catalog [data-testid="template-card-actions--footer"] {
  width: 100%;
  min-width: 0;
  gap: 10px;
}
.sc-route-template-catalog [data-testid="template-card-actions--ownedby"] {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: var(--sc-type-support-size);
}
.sc-route-template-catalog div:has(> [data-testid="header-title"]) + div {
  gap: 10px;
}
.sc-route-template-catalog div:has(> [data-testid="header-title"]) + div > [class*="MuiButton-root"],
.sc-route-template-catalog [data-testid="template-card-actions--create"] {
  flex-shrink: 0;
  min-width: 0;
  min-height: var(--sc-button-compact-height);
  padding: 4px 10px;
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  white-space: nowrap;
}
@media (max-width: 600px) {
  .sc-route-template-catalog [class*="MuiCard-root"] > .MuiBox-root:first-child {
    padding: 10px 12px 6px !important;
  }
  .sc-route-template-catalog [data-testid="template-card-content"] {
    padding-inline: 12px !important;
  }
  .sc-route-template-catalog [data-testid="template-card-actions"] {
    padding-inline: 12px !important;
  }
}
/* tables */
.MuiTableCell-head, .MuiTableCell-root.MuiTableCell-head {
  text-transform: none !important;
  font-size: var(--sc-type-control-size) !important;
  line-height: var(--sc-type-control-line) !important;
  font-weight: var(--sc-font-weight-semibold) !important;
  letter-spacing: normal !important; color: hsl(var(--sc-muted-fg)) !important; }
/* Same reasoning as .sc-table: the cell rule is a separator and takes a
   quarter of the edge colour, not all of it. */
.MuiTableCell-root { border-color: hsl(var(--sc-border) / .25) !important; }
.sc-route-catalog :is(.MuiTableCell-head, .MuiTableCell-body):not(:last-child) {
  text-align: start !important;
}
.sc-route-catalog .MuiTableBody-root .MuiTableCell-root > .MuiTypography-root {
  unicode-bidi: plaintext;
}

/* page + layout */
.sc-page { padding: var(--sc-space-8); background: hsl(var(--sc-bg)); min-height: 100%; }
.sc-h1 { font-size: var(--sc-type-page-size); line-height: var(--sc-type-page-line); font-weight: var(--sc-font-weight-bold); letter-spacing: normal; margin: 0; color: hsl(var(--sc-fg)); }
.sc-sub { color: hsl(var(--sc-muted-fg)); margin-top: var(--sc-space-1); font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); }
.sc-header { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--sc-space-4); margin-bottom: var(--sc-space-6); }
.sc-grid { display: grid; gap: 16px; }
/* Home's cards are a grid of equals: stretch rather than start, so every box
   in a row is the same height, and the cards fill the cell they are given. A
   row of cards each shrunk to its own contents reads as a pile, not a grid. */
.sc-grid-2 { display: grid; gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  /* Every row as tall as the tallest, so the whole grid is one size rather
     than each row finding its own. */
  grid-auto-rows: 1fr;
  align-items: stretch; }
.sc-grid-2 > .sc-card { height: 100%; display: flex; flex-direction: column; }
/* A card asked to take two places does so, and its row still lines up because
   the row height is uniform. */
.sc-grid-2 > .sc-card.sc-span-2 { grid-column: span 2; }
/* The body takes the slack, so headers line up across the row. */
.sc-grid-2 > .sc-card > .sc-card-b { flex: 1 1 auto; }
/* Button links use the button's foreground over the solid accent. */
.sc a.sc-btn-primary { color: hsl(var(--sc-primary-fg)) !important; }
.sc a.sc-btn-outline { color: hsl(var(--sc-fg)) !important; }

/* The home grid follows available content width, including after a sidebar resize. */
.sc-page:has(> .sc-home-welcome) {
  container: platform-home / inline-size;
  --sc-home-section-gap: var(--sc-space-6);
}
.sc-home-overview {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sc-home-section-gap);
  margin-block-end: var(--sc-home-section-gap);
}
.sc-home-request-entry {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(80px, 28%, 192px);
  grid-template-areas: "copy planet" "actions planet" "guide guide";
  align-content: start;
  gap: var(--sc-space-4);
  padding: clamp(16px, 4cqi, 32px);
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius);
  background: linear-gradient(150deg, hsl(var(--sc-card)), hsl(var(--sc-card)) 55%,
    color-mix(in srgb, hsl(var(--sc-card)) 92%, hsl(var(--sc-primary))));
  box-shadow: 0 8px 24px hsl(var(--sc-fg) / .05);
}
.sc-dark .sc-home-request-entry {
  background: linear-gradient(150deg, hsl(var(--sc-card)), hsl(var(--sc-card)) 45%,
    color-mix(in srgb, hsl(var(--sc-card)) 82%, hsl(var(--sc-primary))));
  box-shadow: 0 8px 24px hsl(var(--sc-bg) / .55);
}
.sc-home-request-entry:not(:has(.sc-home-planet)) {
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: "copy" "actions" "guide";
}
.sc-home-request-copy {
  grid-area: copy;
  min-width: 0;
  max-inline-size: 60ch;
  overflow-wrap: anywhere;
}
.sc-home-planet {
  grid-area: planet;
  display: grid;
  place-items: center;
  align-self: center;
  aspect-ratio: 1;
  position: relative;
  background: radial-gradient(circle, hsl(var(--sc-primary) / .2), transparent 70%);
}
.sc-home-planet::before,
.sc-home-planet::after {
  content: '';
  position: absolute;
  inset: 3%;
  border: 1px solid hsl(var(--sc-primary) / .24);
  border-radius: 50%;
}
.sc-home-planet::after { inset: 12%; }
.sc-home-planet .sc-pluto-home {
  inline-size: 64%;
  block-size: auto;
  aspect-ratio: 1;
}
.sc-home-welcome { margin-block-end: var(--sc-home-section-gap); }
.sc-home-welcome-top { display: flex; justify-content: space-between; align-items: start; gap: 8px 16px; margin-bottom: 12px; }
.sc-home-welcome-top .sc-tour { flex: 0 0 auto; min-height: var(--sc-button-height); }
.sc.sc-page .sc-home-greeting {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.sc-home-request-entry h2 { margin: 0; font-size: var(--sc-type-section-size); line-height: var(--sc-type-section-line); letter-spacing: normal; font-weight: var(--sc-font-weight-strong); }
.sc-home-request-entry .sc-sub { margin: 8px 0 0; max-inline-size: 60ch; font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); }
.sc-home-request-guide {
  grid-area: guide;
  border-block-start: 1px solid hsl(var(--sc-border) / .6);
  padding-block-start: var(--sc-space-2);
}
.sc-home-request-guide summary {
  cursor: pointer;
  width: fit-content;
  min-block-size: var(--sc-button-compact-height);
  padding-block: var(--sc-space-1);
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  color: hsl(var(--sc-muted-fg));
}
.sc-home-request-guide summary:hover { color: hsl(var(--sc-fg)); }
.sc-home-request-guide summary:focus-visible {
  outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px;
}
.sc-home-request-steps {
  display: grid;
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  place-items: center;
  border: 1px solid hsl(var(--sc-primary) / .3);
  border-radius: 50%;
  background: hsl(var(--sc-primary) / .09);
  /* Text colour, not the accent: accent digits on an accent tint fell below
     4.5:1 and would vary with the picked palette. The circle keeps the accent. */
  color: hsl(var(--sc-fg));
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
}
.sc-home-request-steps li::marker {
  color: hsl(var(--sc-primary));
  font-weight: var(--sc-font-weight-semibold);
}
.sc-home-request-actions {
  grid-area: actions;
  display: flex;
  align-self: start;
  align-items: stretch;
  flex-wrap: wrap;
  gap: var(--sc-space-2);
}
.sc .sc-home-create-request { min-height: var(--sc-button-height); padding-inline: 16px; gap: var(--sc-button-gap); font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line); font-weight: var(--sc-font-weight-semibold); box-shadow: var(--sc-button-shadow); }
.sc .sc-home-create-request > svg { color: inherit !important; }
.sc .sc-home-view-requests {
  min-height: var(--sc-button-height);
  padding-inline: 16px;
  border-color: hsl(var(--sc-border));
  background: hsl(var(--sc-card));
  color: hsl(var(--sc-fg)) !important;
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  font-weight: var(--sc-font-weight-semibold);
  text-decoration: none;
  box-shadow: 0 1px 2px hsl(var(--sc-fg) / .05);
}
.sc .sc-home-view-requests:hover { border-color: hsl(var(--sc-primary) / .55); background: hsl(var(--sc-accent)); }
.sc-home-request-actions :is(a, button):focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 3px; }
.sc-home-projects { display: grid; justify-items: start; gap: var(--sc-space-2); }
.sc-home-project-card { min-inline-size: 0; }
.sc-home-projects > [aria-live] { display: grid; gap: 6px; min-width: 0; }
.sc-home-projects p { margin: 0; max-inline-size: 70ch; }
.sc.sc-page .sc-home-projects h3 { margin: 0; font-size: var(--sc-type-component-size); font-weight: var(--sc-font-weight-strong); line-height: var(--sc-type-component-line); }
.sc-home-projects > [aria-live] p { font-size: var(--sc-type-body-size); color: hsl(var(--sc-muted-fg)); }
.sc-home-project-list, .sc-home-project-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.sc-home-project-list { list-style: none; margin: 0; padding: 0; }
.sc-home-project-list li {
  padding: 2px 8px;
  font-size: var(--sc-type-control-size);
  border: 1px solid hsl(var(--sc-border));
  border-radius: var(--sc-radius);
  background: hsl(var(--sc-bg));
  overflow-wrap: anywhere;
  min-width: 0;
}
.sc-home-projects summary {
  cursor: pointer;
  padding-block: 8px;
  min-height: 32px;
  width: max-content;
  white-space: nowrap;
  font-size: var(--sc-type-control-size);
}
.sc-home-projects summary:hover { text-decoration: underline; }
.sc-home-projects details { min-width: 0; justify-self: stretch; }
/* The panel aligns with the Home cards while the Hebrew copy has a readable measure. */
.sc-project-membership-copy {
  inline-size: 100%;
  margin-block: 2px 8px;
  padding: 12px 16px;
  border: 1px solid hsl(var(--sc-border) / .55);
  border-inline-start: 3px solid hsl(var(--sc-primary));
  border-radius: var(--sc-radius-sm);
  background: hsl(var(--sc-bg));
  text-align: start;
}
.sc-project-membership-copy p {
  font-size: var(--sc-type-body-size);
  line-height: var(--sc-type-body-line);
  color: hsl(var(--sc-fg));
}
.sc-project-membership-copy p + p { margin-block-start: 8px; }
.sc-project-membership-copy strong { display: block; font-weight: var(--sc-font-weight-strong); }
.sc-project-membership-copy code {
  padding: 1px 4px;
  border-radius: var(--sc-radius-sm);
  background: hsl(var(--sc-accent));
}

.sc-home-grid {
  display: grid;
  gap: var(--sc-home-section-gap);
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
}
.sc-home-grid > * { min-width: 0; }
.sc-home-owned { grid-column: 1 / -1; }
.sc .sc-request-create {
  min-height: var(--sc-button-height);
  padding-inline: var(--sc-space-4);
  font-weight: var(--sc-font-weight-strong);
}
.sc .sc-request-create { gap: 8px; }
.sc-request-favourites { margin-block-start: 20px; }
.sc-request-favourite-card h2 { margin: 0; }
.sc-request-favourite-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: 8px;
  list-style: none;
  margin: 0;
}
.sc-request-favourite-list .sc-action { overflow-wrap: anywhere; }
.sc-home-queue-heading {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 16px;
  padding-bottom: 12px;
}
.sc-home-resource-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 12px;
}
.sc-home-welcome :is(a, button, summary):focus-visible,
.sc-home-grid :is(a, button):focus-visible,
.sc-nav-item:focus-visible,
.sc-request-queues a:focus-visible,
.sc-request-table:focus-visible,
.sc-request-back:focus-visible,
.sc-header .sc-btn:focus-visible {
  outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px;
}
.sc-home-resource-list { list-style: none; margin: 0; }
.sc-home-resource-list li {
  padding: 14px;
  background: hsl(var(--sc-bg));
  border: 1px solid hsl(var(--sc-border));
  border-radius: var(--sc-radius);
  overflow-wrap: anywhere;
}
.sc-home-resource-list h3 { margin: 0; font-size: var(--sc-type-body-size); font-weight: var(--sc-font-weight-semibold); }
.sc-home-resource-list p { margin: 6px 0 0; }
.sc-home-resource-list dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 4px 12px;
  font-size: var(--sc-type-control-size);
  margin: 12px 0 0;
}
.sc-home-resource-list dt { color: hsl(var(--sc-muted-fg)); }
.sc-home-resource-list dd { margin: 0; }
.sc-home-resource-list li { display: flex; flex-direction: column; }
.sc-home-resource-list h3 { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.sc-home-resource-list h3 .sc-badge { flex: none; }
.sc-resource-foot { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; margin-block-start: auto; }
.sc-resource-activity { display: inline-flex; flex: none; font-size: var(--sc-type-control-size); }
.sc .sc-home-resource-list h3 .sc-link { font-weight: var(--sc-font-weight-bold); }
.sc-resources-list .sc-home-resource-list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
@media (max-width: 1100px) { .sc-resources-list .sc-home-resource-list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 700px) { .sc-resources-list .sc-home-resource-list { grid-template-columns: minmax(0, 1fr); } }
.sc-resource-filters { display: flex; flex-wrap: wrap; gap: 10px; padding-block-end: 0; }
.sc-resource-filters .sc-input { flex: 1 1 260px; }
.sc-resource-filters .sc-select { flex: 0 1 180px; width: auto; }
.sc-pager { display: flex; justify-content: center; align-items: center; gap: 12px; }
.sc-pager button:dir(rtl) { transform: scaleX(-1); }
.sc-request-resource-filter { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-bottom: 12px; overflow-wrap: anywhere; }
.sc-page:has(> .sc-resources-list) .sc-header { flex-wrap: wrap; }
@media (max-width: 600px) {
  .sc-page:has(> .sc-resources-list) { padding: 16px; }
}
@container platform-home (min-width: 960px) {
  .sc-home-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container platform-home (min-width: 840px) {
  .sc-home-overview { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); }
}
@container platform-home (max-width: 480px) {
  .sc-home-request-entry {
    grid-template-areas: "copy planet" "actions actions" "guide guide";
  }
  .sc-home-planet { align-self: start; }
  .sc-home-request-actions > a { flex: 1 1 100%; }
}
.sc-action { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: var(--sc-radius);
  background: color-mix(in srgb, hsl(var(--sc-bg)) 90%, hsl(var(--sc-primary)) 10%);
  border: var(--sc-border-w) solid color-mix(in srgb, hsl(var(--sc-border)) 80%, hsl(var(--sc-primary)) 20%);
  text-decoration: none; transition: background .12s, border-color .12s; }
.sc-action:hover, .sc-action:focus-visible {
  background: hsl(var(--sc-primary) / .14) !important;
  border-color: hsl(var(--sc-primary) / .55);
}
.sc-action-l { font-weight: var(--sc-font-weight-semibold); color: hsl(var(--sc-fg)); }
.sc-action-h { font-size: var(--sc-type-control-size); }

/* card */
.sc-card { background: hsl(var(--sc-card)); color: hsl(var(--sc-card-fg));
  border: var(--sc-border-w) solid hsl(var(--sc-border)); border-radius: var(--sc-radius); overflow: hidden; }
/* A surface holding a table keeps its corners, and clips the table to them.
   This was square for a long time, and the reason is worth keeping: the table
   sits 1px inside its Paper and used to paint an opaque header background into
   the corner, so clipping cut the table's own corners off and not clipping let
   that square corner cover the surface's arc. Both shipped in turn, and zero
   was the only geometry where neither happened.
   What changed is the header: it no longer paints its own opaque ground, so
   there is nothing square left to fight the arc, and clipping simply follows
   it. Re-checked in the running app in both registers before this went back.
   Keep the two together — a radius without the clip brings the old bug back. */
.sc-card:has(table),
[class*="MuiCard-root"]:has(table),
.MuiPaper-root:has(table) {
  overflow: hidden !important;
  border-radius: var(--sc-radius) !important;
}
/* The template filter's search arrived as MUI's underline input: a rule under
   the text and nothing else, which is the one control on that page that looks
   like it belongs to a different app. It takes the same box every other field
   here has — edge, radius, and a ring when it is focused — and the underline
   pseudo-elements that would otherwise draw a second line under the box are
   turned off.
   The ground is inherited, not named: this field sits on a card, and it used
   to declare --sc-bg, which mismatched the card in 9 of the 11 modes. See the
   note on .sc-input below. */
.sc-route-create [class*="MuiInput-root"] {
  min-height: var(--sc-button-height);
  background: var(--sc-input-bg);
  border: var(--sc-border-w) solid hsl(var(--sc-input));
  border-radius: var(--sc-radius-sm);
  padding: 4px var(--sc-field-x);
}
/* A dropdown is as tall as the inputs beside it: its own box brings the height. */
.sc-route-create [class*="MuiInput-root"]:has(> .MuiSelect-select) {
  padding: 0 !important;
}
.sc-route-create [class*="MuiInput-root"] > .MuiSelect-select.MuiInputBase-input {
  height: calc(var(--sc-button-height) - 2px);
}
.sc-route-create [class*="MuiInput-root"].Mui-error {
  border-color: hsl(var(--sc-destructive));
}
.sc-route-create [class*="MuiInput-root"].Mui-disabled {
  opacity: .55;
  background: hsl(var(--sc-muted) / .5);
  cursor: not-allowed;
}
.sc-route-create [class*="MuiInput-root"] textarea {
  padding-block: 4px;
}
/* Label position, notch and outline geometry used to live here, scoped to
   .sc-route-create. They now live in theme.tsx (MuiInputLabel /
   MuiOutlinedInput), because a route-scoped rule cannot tell MUI's standard
   variant from its outlined one: the inset that a boxed standard field needs
   pushed the outlined label off its own <legend> notch. This sheet may still
   colour an input; it must not move its label. */
.sc-route-create [class*="MuiInput-underline"]::before,
.sc-route-create [class*="MuiInput-underline"]::after {
  display: none !important;
}
/* A plain template field's label is set as the .sc-label over our own fields
   (DynamicSelect and the rest) instead of the chrome rule above, which made it
   a 14px placeholder. Type only — theme.tsx pins where it sits. The weight and
   tracking answer the global !important label rule; colour leaves focus and
   error to that rule and to MUI. Standard and outlined (the pickers) alike,
   as in theme.tsx. */
.sc-route-create [class*="MuiInputLabel-formControl"]:not([class*="MuiInputLabel-filled"]) {
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  font-weight: var(--sc-font-weight-semibold) !important;
  letter-spacing: normal !important;
}
.sc-route-create [class*="MuiInputLabel-formControl"]:not([class*="MuiInputLabel-filled"]):not(.Mui-focused):not(.Mui-error) {
  color: hsl(var(--sc-fg));
}
.sc-route-create [class*="MuiFormLabel-root"]:not([class*="MuiInputLabel-root"]) {
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  font-weight: var(--sc-font-weight-semibold);
  color: hsl(var(--sc-fg));
  margin-bottom: var(--sc-space-2);
}
/* MUI hides a placeholder (opacity 0, !important) while its label is
   unshrunk, because the label would be sitting on top of it. Pinned above the
   box, it no longer is, so the placeholder shows at rest as it does on focus. */
.sc-route-create label[data-shrink="false"] + [class*="MuiInputBase-formControl"] [class*="MuiInputBase-input"]::placeholder {
  opacity: 0.5 !important;
}
.sc-route-create [class*="MuiInput-root"].Mui-focused:not(.Mui-error) {
  border-color: hsl(var(--sc-ring));
}
.sc-route-create [class*="MuiInput-root"].Mui-focused {
  outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px;
  box-shadow: none;
}
.sc-route-create [class*="MuiInput-root"].Mui-error {
  border-color: hsl(var(--sc-destructive));
}

/* Request form: keep Backstage's Scaffolder step flow, while giving its
   fields and progress a clear, compact Pluto surface. MUI's stable stepper
   class anchors the adjacent form region; no plugin implementation is patched. */
.sc-route-create [class*="MuiStepper-root"] {
  max-width: 1040px;
  margin: 0 auto 4px;
  padding: 16px 20px 8px;
  background: transparent;
  box-shadow: none;
}
.sc-route-create [class*="MuiStepLabel-label"] {
  color: hsl(var(--sc-muted-fg));
  font-size: var(--sc-type-control-size);
  font-weight: var(--sc-font-weight-medium);
  line-height: var(--sc-type-control-line);
  text-wrap: balance;
}
.sc-route-create [class*="MuiStepLabel-active"] {
  color: hsl(var(--sc-fg)) !important;
  font-weight: var(--sc-font-weight-bold);
}
.sc-route-create [class*="MuiStepIcon-root"] {
  color: hsl(var(--sc-muted)) !important;
}
.sc-route-create [class*="MuiStepIcon-text"] {
  fill: hsl(var(--sc-fg)) !important;
  font-weight: var(--sc-font-weight-semibold);
}
.sc-route-create [class*="MuiStepIcon-root"][class*="Mui-active"],
.sc-route-create [class*="MuiStepIcon-root"][class*="Mui-completed"],
.sc-route-create [class*="MuiStepIcon-root"][class*="MuiStepIcon-active"],
.sc-route-create [class*="MuiStepIcon-root"][class*="MuiStepIcon-completed"] {
  color: hsl(var(--sc-primary)) !important;
}
.sc-route-create [class*="MuiStepIcon-root"]:is([class*="Mui-active"], [class*="Mui-completed"], [class*="MuiStepIcon-active"], [class*="MuiStepIcon-completed"]) [class*="MuiStepIcon-text"] {
  fill: hsl(var(--sc-primary-fg)) !important;
}
.sc-route-create [class*="MuiStepper-root"] + div {
  max-inline-size: 640px;
  margin: 0 auto 16px;
  padding: 16px 24px 24px !important;
}
.sc-route-create [class*="MuiStepper-root"] + div [class*="MuiFormControl-root"] {
  width: 100%;
  margin-block: 0;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiFormControlLabel-root {
  margin-block: 0;
  min-height: 32px;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiFormHelperText-root {
  margin-top: 4px;
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
}
/* Compact section headings inside forms instead of 24px h5 titles + tall dividers. */
.sc-route-create [class*="MuiStepper-root"] + div .MuiTypography-h5 {
  font-size: var(--sc-type-component-size) !important;
  line-height: var(--sc-type-component-line) !important;
  font-weight: var(--sc-font-weight-semibold) !important;
  color: hsl(var(--sc-fg));
  margin: 0 !important;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiPaper-root .MuiTypography-h5 {
  font-size: var(--sc-type-control-size) !important;
  line-height: var(--sc-type-control-line) !important;
  color: hsl(var(--sc-muted-fg));
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiBox-root:has(> .MuiTypography-h5) {
  margin: 0 0 8px !important;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiDivider-root {
  margin-top: 6px !important;
  background-color: hsl(var(--sc-border) / .55) !important;
}
/* Clean 2-column field flow for ObjectFieldTemplate so short sibling inputs
   (CPU + Netmask, IP + Gateway, Project + Location) sit side by side while
   arrays, toggles, textareas, and complex Pluto fields span full width. */
.sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container.MuiGrid-spacing-xs-2 {
  display: grid !important;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
  width: 100% !important;
  margin: 8px 0 0 !important;
  align-items: start;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container.MuiGrid-spacing-xs-2 > .MuiGrid-item {
  max-width: none !important;
  flex-basis: auto !important;
  padding: 0 !important;
  margin: 0 !important;
  min-width: 0;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container.MuiGrid-spacing-xs-2 > .MuiGrid-item:is(
  :only-child,
  :has(.MuiPaper-root),
  :has(.MuiGrid-container),
  :has(textarea),
  :has(input[type="checkbox"]),
  :has(input[type="radio"]),
  :has(input[type="file"]),
  :has(.sc-quota-limits),
  :has(.sc-catalog-picker-mode)
) {
  grid-column: 1 / -1;
}
/* Flatten RJSF's nested Paper elevation={2} array wrappers into a quiet,
   modern hierarchy instead of heavy Russian-doll cards. */
.sc-route-create [class*="MuiStepper-root"] + div .MuiPaper-elevation2 {
  background: hsl(var(--sc-muted) / .24) !important;
  border: 1px solid hsl(var(--sc-border) / .75) !important;
  box-shadow: none !important;
  border-radius: var(--sc-radius) !important;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiPaper-elevation2 > .MuiBox-root {
  padding: 12px 14px !important;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiPaper-elevation2 .MuiPaper-elevation2 {
  background: hsl(var(--sc-card)) !important;
  border: 1px solid hsl(var(--sc-border)) !important;
  box-shadow: 0 1px 2px hsl(var(--sc-fg) / .04) !important;
  border-radius: var(--sc-radius-sm) !important;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiPaper-elevation2 .MuiBox-root:has(> .MuiPaper-elevation2) {
  margin-bottom: 8px !important;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiPaper-elevation2 .MuiPaper-elevation2 .MuiPaper-elevation2 {
  background: hsl(var(--sc-muted) / .22) !important;
  border: 1px dashed hsl(var(--sc-border)) !important;
  box-shadow: none !important;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiPaper-elevation2 .MuiPaper-elevation2 .MuiPaper-elevation2 > .MuiBox-root {
  padding: 8px 10px !important;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiPaper-elevation2 .MuiPaper-elevation2 .MuiPaper-elevation2 .MuiPaper-elevation2 {
  background: hsl(var(--sc-card)) !important;
  border: 1px solid hsl(var(--sc-border) / .75) !important;
}
/* Stack array item action buttons vertically at the top-end edge so they claim
   ~32px instead of ~140px of horizontal space beside every item card. */
.sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container:has(> .MuiGrid-item > .MuiBox-root > .MuiPaper-elevation2) {
  display: flex !important;
  align-items: flex-start !important;
  flex-wrap: nowrap !important;
  gap: 6px;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container:has(> .MuiGrid-item > .MuiBox-root > .MuiPaper-elevation2) > .MuiGrid-item:last-child:not(:first-child) {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-top: 2px;
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container:has(> .MuiGrid-item > .MuiBox-root > .MuiPaper-elevation2) > .MuiGrid-item:last-child:not(:first-child) .MuiIconButton-root {
  padding: 4px !important;
  min-width: 28px;
  min-height: 28px;
  border-radius: var(--sc-radius-sm);
}
.sc-route-create [class*="MuiStepper-root"] + div .MuiBox-root:has(> .array-item-add) {
  margin-top: 6px !important;
}
.sc-route-create [class*="MuiStepper-root"] + div .array-item-add {
  min-height: var(--sc-button-compact-height);
  padding: 4px 10px !important;
}

/* File picker (FileField.tsx) */
.sc-file-box {
  position: relative;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 10px 12px;
  border-radius: var(--sc-radius-sm);
  border: var(--sc-border-w) dashed hsl(var(--sc-input));
  background: var(--sc-input-bg);
}
.sc-file-box:focus-within {
  border-color: hsl(var(--sc-ring));
  outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px;
}
.sc-file-box.is-invalid { border-color: hsl(var(--sc-destructive)); }
.sc-file-trigger-disabled { opacity: .55; pointer-events: none; cursor: not-allowed; }
.sc-file-native {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.sc-file-meta {
  flex: 1 1 180px;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  color: hsl(var(--sc-fg));
}
.sc-json-edit-row { white-space: normal !important; }
.sc-json-edit-row .sc-field { margin-bottom: 10px; }
.sc-json-toggle-btn {
  display: inline-flex;
  align-items: center;
  border: 0;
  background: transparent;
  padding: 2px 4px;
  font: inherit;
  color: inherit;
  cursor: pointer;
  border-radius: var(--sc-radius-sm);
}
.sc-json-toggle-btn:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-navset-row { flex-wrap: wrap; }
.sc-route-create [class*="MuiStepper-root"] + div form > div:last-child {
  align-items: center;
  justify-content: flex-end;
  gap: var(--sc-space-2);
  margin-top: var(--sc-space-6);
  padding-top: var(--sc-space-4);
  border-top: 1px solid hsl(var(--sc-border) / .75);
}
.sc-route-create [class*="MuiStepper-root"] + div form > div:last-child button {
  min-height: var(--sc-button-height);
  border-radius: var(--sc-radius-sm);
}
.sc-route-create [class*="MuiStepper-root"] + div form > div:last-child button:focus-visible {
  outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .sc-route-create [class*="MuiStepper-root"] {
    justify-content: flex-start;
    padding: 12px 4px 8px;
  }
  .sc-route-create [class*="MuiStep-root"] {
    min-width: 82px;
    padding-inline: 4px;
  }
  .sc-route-create [class*="MuiStepLabel-label"] {
    font-size: var(--sc-type-support-size);
  }
  .sc-route-create [class*="MuiStepper-root"] + div {
    margin-bottom: 14px;
    padding: 12px 12px 16px !important;
  }
  .sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container.MuiGrid-spacing-xs-2 {
    grid-template-columns: minmax(0, 1fr);
  }
  /* No room beside an item: its buttons go in a row above it. */
  .sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container:has(> .MuiGrid-item > .MuiBox-root > .MuiPaper-elevation2) {
    flex-direction: column-reverse !important;
    align-items: stretch !important;
  }
  .sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container:has(> .MuiGrid-item > .MuiBox-root > .MuiPaper-elevation2) > .MuiGrid-item:last-child:not(:first-child) {
    flex-direction: row;
    justify-content: flex-end;
  }
  .sc-route-create [class*="MuiStepper-root"] + div form > div:last-child {
    justify-content: stretch;
  }
  .sc-route-create [class*="MuiStepper-root"] + div form > div:last-child button {
    flex: 1 1 120px;
  }
}

/* A table's title is the heading of the thing under it, and it arrived at
   14px — smaller than the card titles beside it and no larger than its own
   column headers. Scoped to the toolbar so it cannot reach an h5 in prose. */
[class*="MuiToolbar-root"] [class*="MuiTypography-h5"],
[class*="MuiToolbar-root"] [class*="MuiTypography-h6"] {
  font-size: var(--sc-type-component-size) !important;
  line-height: var(--sc-type-component-line) !important;
  font-weight: var(--sc-font-weight-strong) !important;
  letter-spacing: normal !important;
}
/* A table title and its search toolbar need separate rows on narrow pages. */
@container pluto-content (max-width: 639px) {
  [class*="MuiToolbar-root"]:has(> [class*="MuiToolbar-root"] .MuiInputAdornment-positionEnd) {
    flex-direction: column;
    align-items: stretch;
    gap: var(--sc-space-2);
    padding-block: var(--sc-space-4);
  }
  [class*="MuiToolbar-root"]:has(> [class*="MuiToolbar-root"] .MuiInputAdornment-positionEnd)
    :is([class*="MuiTypography-h5"], [class*="MuiTypography-h6"]) {
    white-space: normal;
  }
  [class*="MuiToolbar-root"] > [class*="MuiToolbar-root"]:has(.MuiInputAdornment-positionEnd) {
    min-height: 0;
    padding: 0;
  }
  [class*="MuiToolbar-root"] > [class*="MuiToolbar-root"] .MuiFormControl-root {
    width: 100%;
  }
}
/* The action that sits above a table — Create, Register, Refresh — is the one
   control on the page most likely to be wanted, and it was set at the 400 the
   uppercase chrome rule gives everything. */
[class*="MuiButton-root"], [class*="bui-Button"] {
  font-weight: var(--sc-font-weight-semibold) !important;
}
/* And the scroll goes on the container that owns the width, so a wide table
   scrolls rather than being cut. */
.MuiTableContainer-root { overflow-x: auto; max-width: 100%; }
:is(.sc-table, .MuiTable-root, [class*="bui-Table"]) :is(th, td) {
  word-break: normal !important;
  overflow-wrap: normal !important;
  hyphens: none;
}
.sc-card-h { padding: var(--sc-space-4) var(--sc-space-6) 0; }
/* Title and its optional action share a row; the action keeps to the right and
   never squeezes the title, which wraps first. */
.sc-card-hrow { display: flex; align-items: baseline; justify-content: space-between; gap: var(--sc-space-2) var(--sc-space-4);
  /* Header actions keep their size, so on a narrow card they move under the
     title instead of squeezing it. */
  flex-wrap: wrap; }
.sc-card-action { flex: 0 0 auto; font-size: var(--sc-type-body-size); }
/* A header action is a short label beside the title: one line, never squeezed
   into a column (.sc-btn otherwise breaks anywhere when a flex row shrinks it). */
.sc-card-action .sc-btn { white-space: nowrap; overflow-wrap: normal; flex-shrink: 0; }
.sc-card-title { margin: 0; font-size: var(--sc-type-component-size); line-height: var(--sc-type-component-line); font-weight: var(--sc-font-weight-strong); }
.sc-card-desc { color: hsl(var(--sc-muted-fg)); font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); margin-top: var(--sc-space-2); }
.sc-card-b { padding: var(--sc-space-4) var(--sc-space-6); }
.sc-request-head-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 10px; }

/* buttons */
.sc-btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--sc-button-gap);
  border-radius: var(--sc-radius-sm); font-weight: var(--sc-font-weight-semibold); cursor: pointer; border: var(--sc-border-w) solid transparent;
  white-space: normal; text-align: center; overflow-wrap: anywhere; text-decoration: none; }
.sc-btn:disabled { opacity: .5; cursor: not-allowed; }
.sc-btn-primary { background: hsl(var(--sc-primary)); color: hsl(var(--sc-primary-fg)); }
.sc-btn-primary:hover:not(:disabled) { background: hsl(var(--sc-primary) / .9); }
.sc-btn-outline { background: hsl(var(--sc-card)); border-color: hsl(var(--sc-border)); color: hsl(var(--sc-fg)); }
.sc-btn-outline:hover:not(:disabled) { background: hsl(var(--sc-accent)); }
.sc-btn-ghost { background: transparent; color: hsl(var(--sc-fg)); }
.sc-btn-ghost:hover:not(:disabled) { background: hsl(var(--sc-accent)); }
/* Outline shape in the danger colour: a text-only destructive action had no
   visible control boundary next to the outlined buttons beside it. */
.sc-btn-destructive { background: transparent; color: hsl(var(--sc-destructive)); border-color: hsl(var(--sc-destructive)); }
.sc-btn-destructive:hover:not(:disabled) { background: hsl(var(--sc-destructive) / .1); }
/* Neutral at rest, red under the pointer. A control that ends a running
   workflow sits in a toolbar beside ordinary ones, and a permanently red button
   there reads as an error the page is reporting rather than an action offered.
   The colour arrives on the reach, which is when the warning is useful.
   Layered on a variant rather than replacing one, so it keeps that variant's
   geometry: .sc-btn-outline .sc-btn-danger is an outline button that turns. */
.sc-btn-danger:hover:not(:disabled),
.sc-btn-danger:focus-visible:not(:disabled) {
  background: hsl(var(--sc-destructive) / .12);
  border-color: hsl(var(--sc-destructive));
  color: hsl(var(--sc-destructive));
}

/* badge */
.sc-badge { display: inline-flex; align-items: center; gap: 4px; height: var(--sc-badge-height); padding: 2px 8px;
  border-radius: var(--sc-radius-sm); font-family: var(--sc-font-ui); font-size: var(--sc-type-support-size); line-height: var(--sc-type-support-line); font-weight: var(--sc-font-weight-semibold); letter-spacing: normal; border: var(--sc-border-w) solid hsl(var(--sc-border)); box-shadow: none;
  white-space: nowrap; max-width: 100%; }
.sc-dot { width: 7px; height: 7px; border-radius: var(--sc-radius); background: currentColor; }
/* [flare] Badge fills are dithered, not washed. The NES had no alpha channel, so
   a tint was a checkerboard — and a 4px checker is visibly a grid where a flat
   12% wash is just a pale rectangle.
   Each variant declares the colour of a filled cell in --sc-cell; the pattern
   itself is written once. Keeping the cell colour in a custom property is also
   what makes the contrast measurable: the worst case for the text is a filled
   cell, and that is exactly this value composited over the page.
   The text colours below are darker than the tokens they came from. Measured
   across all six schemes, every variant failed 4.5:1 before this change — the
   worst was the primary badge on the amber accent at 1.84:1 — and the dither
   costs a little more contrast on top. color-mix darkens the accent whatever
   the picker is set to, which a fixed hex cannot do. */
.sc-badge[class*="sc-badge-"] {
  background-color: transparent;
  background-image: repeating-conic-gradient(
    var(--sc-cell, transparent) 0% 25%, transparent 0% 50%);
  background-size: 4px 4px;
}
.sc-badge-muted { --sc-cell: hsl(240 5% 62% / .38); color: hsl(var(--sc-on-muted)); }
.sc-badge-primary { --sc-cell: hsl(var(--sc-primary) / .22);
  color: color-mix(in srgb, hsl(var(--sc-primary)) 52%, black); }
.sc-badge-success { --sc-cell: hsl(var(--sc-success) / .26); color: hsl(var(--sc-on-success)); }
.sc-badge-warning { --sc-cell: hsl(var(--sc-warning) / .3); color: hsl(var(--sc-on-warning)); }
.sc-badge-destructive { --sc-cell: hsl(var(--sc-destructive) / .24); color: hsl(var(--sc-on-destructive)); }

/* table */
.sc-table { width: 100%; border-collapse: collapse; font-size: var(--sc-type-body-size); }
/* A row rule is a separator, not an edge. At full strength it is the same
   weight as the card's own border, and on a dark ground that reads as a bright
   line every row -- literally white in Slush, whose border token IS 0 0% 100%,
   and near-white in Foudre. The MUI table this sits beside already draws its
   rules at a quarter, so matching it also stops one card's table looking
   heavier than the next. */
.sc-table th { text-align: start; padding: 8px 16px; font-size: var(--sc-type-control-size); font-weight: var(--sc-font-weight-semibold);
  text-transform: none; letter-spacing: normal; color: hsl(var(--sc-muted-fg));
  border-bottom: 1px solid hsl(var(--sc-border) / .25); }
.sc-table td { padding: 12px 14px; border-bottom: 1px solid hsl(var(--sc-border) / .25); color: hsl(var(--sc-fg)); }
.sc-cell-ellip { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sc-table-action { width: 52px; text-align: center; }
.sc-request-cleanup-row .sc-table-action { width: 112px; }
.sc-cleanup-review-shortcut { white-space: nowrap; }
.sc-icon-link { display: inline-flex; align-items: center; justify-content: center;
  width: var(--sc-button-height); height: var(--sc-button-height); border: 1px solid hsl(var(--sc-border));
  border-radius: var(--sc-radius-sm); color: hsl(var(--sc-fg)); padding: 0;
  background: hsl(var(--sc-card)); box-shadow: 0 1px 2px hsl(var(--sc-fg) / .06);
  cursor: pointer; font: inherit; }
.sc-icon-link:hover, .sc-icon-link:focus-visible {
  border-color: hsl(var(--sc-primary) / .7); color: hsl(var(--sc-primary)); background: hsl(var(--sc-accent)); }
.sc-icon-link:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-icon-link-disabled { opacity: .38; cursor: wait; }
/* Horizontal scroll for tables too wide for their card (card still clips to its corners). */
.sc-table-wrap { overflow-x: auto; max-width: 100%; }
.sc-request-table { container: request-results / inline-size; }
.sc-request-table:focus-visible { outline-offset: -2px; }
.sc-request-table td { font-variant-numeric: tabular-nums; }
/* Pending cleanup is request work that needs attention now. */
.sc-home-cleanup-area {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px 16px;
  padding: 16px 20px;
  border: 1px solid hsl(var(--sc-warning) / .5);
  border-inline-start: 4px solid hsl(var(--sc-warning));
  border-radius: var(--sc-radius);
  background: color-mix(in srgb, hsl(var(--sc-card)), hsl(var(--sc-warning)) 8%);
}
.sc .sc-home-cleanup-icon {
  width: 26px;
  height: 26px;
  color: #facc15 !important;
}
.sc .sc-home-cleanup-icon path {
  fill: #facc15 !important;
  stroke: #422006;
  stroke-width: 1.4;
  stroke-linejoin: round;
  paint-order: stroke fill;
}
.sc-home-cleanup-copy h2 { margin: 0; font-size: var(--sc-type-section-size); line-height: var(--sc-type-section-line); font-weight: var(--sc-font-weight-strong); text-wrap: balance; }
.sc-home-cleanup-copy p { margin: 5px 0 0; font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); max-inline-size: 68ch; }
.sc .sc-home-cleanup-link {
  min-height: var(--sc-button-height);
  background: hsl(var(--sc-card));
  border-color: hsl(var(--sc-warning) / .6);
  font-weight: var(--sc-font-weight-strong);
}
.sc .sc-home-cleanup-link:hover { background: hsl(var(--sc-accent)); }
@container platform-home (max-width: 700px) {
  .sc-home-cleanup-area { grid-template-columns: auto minmax(0, 1fr); align-items: start; padding: 14px; }
  .sc-home-cleanup-link { grid-column: 2; justify-self: start; white-space: normal; height: auto; }
}
.sc-home-request-empty {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 4px clamp(14px, 2vw, 20px) 16px;
  padding: 12px;
  border-radius: var(--sc-radius);
  background: hsl(var(--sc-bg));
}
.sc-home-request-empty p { margin: 0; font-size: var(--sc-type-body-size); font-weight: var(--sc-font-weight-medium); }
.sc-home-request-empty-icon {
  display: grid;
  place-items: center;
  flex: 0 0 38px;
  height: 38px;
  border-radius: 50%;
  background: hsl(var(--sc-primary) / .12);
}
.sc .sc-home-request-empty-icon svg {
  width: 21px;
  height: 21px;
  color: hsl(var(--sc-fg));
}
.sc-home-request-list { list-style: none; padding: 0; margin: 0; }
.sc-home-request-list > li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 40%);
  gap: 8px 16px;
  padding: 12px 20px;
  border-top: 1px solid hsl(var(--sc-border) / .35);
}
.sc-home-request-list > li > div { min-width: 0; overflow-wrap: anywhere; }
.sc-home-request-meta, .sc-queue-status .sc-queue-status-team { font-size: var(--sc-type-control-size); color: hsl(var(--sc-muted-fg)); }
.sc-queue-status { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; align-content: start; gap: 4px; min-width: 0; }
.sc .sc-queue-status .sc-badge,
.sc :is(.sc-request-back ~ .sc-header) .sc-state .sc-badge {
  background: var(--sc-cell, hsl(var(--sc-bg)));
  color: hsl(var(--sc-fg));
  font-size: var(--sc-type-control-size);
  min-height: 24px;
  height: auto;
  padding: 3px 8px;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
.sc-queue-status .sc-badge-primary { --sc-status-tone: var(--sc-primary); }
.sc-queue-status .sc-badge-success { --sc-status-tone: var(--sc-success); }
.sc-queue-status .sc-badge-warning { --sc-status-tone: var(--sc-warning); }
.sc-queue-status .sc-badge-destructive { --sc-status-tone: var(--sc-destructive); }
.sc-queue-cleanup-status .sc-badge { white-space: nowrap; }
.sc .sc-queue-status .sc-badge {
  border: 1px solid hsl(var(--sc-status-tone, var(--sc-muted-fg)) / .34);
  border-radius: 999px;
  background: hsl(var(--sc-status-tone, var(--sc-muted-fg)) / .12);
  padding-inline: 9px;
  font-weight: var(--sc-font-weight-semibold);
  overflow-wrap: normal;
}
.sc .sc-queue-status .sc-dot {
  flex: 0 0 6px;
  height: 6px;
  border-radius: 50%;
  background: hsl(var(--sc-status-tone, var(--sc-muted-fg)));
}
.sc-request-results td { vertical-align: middle; }
.sc-request-results .sc-request-result-status { min-inline-size: 168px; }
.sc-request-result-status .sc-queue-status-team { max-inline-size: 100%; }
.sc-request-result-name { white-space: nowrap; }
@container request-results (max-width: 760px) {
  .sc-request-results, .sc-request-results tbody { display: block; }
  .sc-request-results thead {
    position: absolute;
    width: 1px; height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .sc-request-results tbody tr {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: 6px 12px;
    padding: 12px 16px;
    border-bottom: 1px solid hsl(var(--sc-border) / .4);
  }
  .sc-request-results tbody tr:last-child { border-bottom: 0; }
  .sc-request-results.sc-table td { border: 0; padding: 0; }
  .sc-request-result-name,
  .sc-request-result-status .sc-queue-status-team {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sc-request-results .sc-request-result-status { grid-column: 2; grid-row: 2; min-inline-size: 0; }
  .sc-request-results .sc-table-action { grid-column: 3; grid-row: 1 / span 2; width: auto; }
  .sc-request-results .sc-request-result-meta { display: none; }
  .sc-request-results.sc-table tbody td:first-child::before { content: none; }
}
@media (max-width: 500px) {
  .sc-home-request-list > li { grid-template-columns: minmax(0, 1fr); padding: 12px 16px; }
}
/* Workflow pod logs */
.sc-workflow-logs { margin-top: 20px; }

.sc-workflow-logs-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.sc-workflow-logs-tabs .sc-workflow-logs-tablist {
  flex: 1;
  min-width: 0;
  min-height: 36px;
}

.sc-workflow-logs-tabs .MuiTab-root {
  min-width: 0;
  max-width: min(360px, 66vw);
  min-height: 36px;
  padding: 6px 12px;
}

.sc-workflow-logs-tabs .MuiTab-root:hover {
  background-color: transparent;
}

.sc-workflow-logs-tab-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sc-type-control-size);
}

.sc-workflow-logs-tabs .MuiTab-root:hover .sc-workflow-logs-tab-label {
  color: hsl(var(--sc-primary));
}

.sc-pod-log-panel {
  --sc-log-surface: #13171f;
  --sc-log-border: #2b3442;
  --sc-log-text: #dce4ef;
  --sc-log-muted: #9aa8bb;
  --sc-log-mono: var(--sc-font-mono);
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--sc-log-border);
  border-radius: 12px;
  background: var(--sc-log-surface);
  box-shadow: 0 8px 26px rgb(10 16 24 / .16);
}

.sc-pod-log-panel .sc-pod-log-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 20px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--sc-log-border);
  background: #1b222d;
}

.sc-pod-log-title { min-width: 0; }

.sc-pod-log-panel .sc-pod-log-failure-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 5px;
  color: #ffadb4;
  font-size: var(--sc-type-support-size);
  font-weight: var(--sc-font-weight-semibold);
}

.sc-pod-log-failure-label::before {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}

.sc-pod-log-panel .sc-pod-log-title h3 {
  margin: 0 0 6px;
  color: #f1f5fb;
  font-size: var(--sc-type-component-size);
  font-weight: var(--sc-font-weight-strong);
  line-height: var(--sc-type-component-line);
  overflow-wrap: anywhere;
}

.sc-pod-log-panel .sc-pod-log-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
}

.sc-pod-log-panel .sc-pod-log-meta code,
.sc-pod-log-panel .sc-pod-log-meta span {
  color: var(--sc-log-muted);
  font-size: var(--sc-type-support-size);
}

.sc-pod-log-panel .sc-pod-log-meta code {
  font-family: var(--sc-log-mono) !important;
  overflow-wrap: anywhere;
}

.sc-pod-log-panel .sc-pod-log-retry {
  height: 32px;
  padding-inline: 12px;
  border: 1px solid #53647d;
  border-radius: 7px;
  background: transparent;
  color: #e1ebfc;
  font-size: var(--sc-type-control-size);
  white-space: nowrap;
}

.sc-pod-log-panel .sc-pod-log-retry:hover:not(:disabled) {
  border-color: #8c9eb8;
  background: #2a3546;
}

/* The popover a workflow node or a retry button opens: its actions, then a
   one-line confirmation that names the workflow before anything restarts. */
.sc-workflow-menu {
  max-width: 300px;
  padding: 8px;
  font-size: var(--sc-type-control-size);
}

.sc-workflow-menu [role="group"] {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}

.sc-workflow-menu code {
  font-family: var(--sc-log-mono, monospace) !important;
  font-size: var(--sc-type-support-size);
  overflow-wrap: anywhere;
}

.sc-workflow-menu .sc-workflow-menu-hint {
  color: hsl(var(--sc-muted-fg));
  font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line);
}

.sc-pod-log-panel .sc-pod-log-body > p {
  margin: 12px 18px;
  color: var(--sc-log-text);
}

.sc-pod-log-panel .sc-pod-log-body > [role="alert"] { color: #f9b3b5; }

.sc-pod-log-panel .sc-pod-log-body > select {
  width: auto;
  max-width: calc(100% - 36px);
  margin: 12px 18px;
}

.sc-pod-log-panel .sc-pod-log-viewport {
  max-height: min(470px, 50vh);
  max-width: 100%;
  overflow: auto;
  scrollbar-color: #697991 var(--sc-log-surface);
  scrollbar-width: thin;
}

.sc-pod-log-viewport:focus-visible {
  outline: 2px solid #9cbafe;
  outline-offset: -2px;
}

.sc-pod-log-lines {
  display: flex;
  width: max-content;
  min-width: 100%;
}

.sc-pod-log-panel .sc-pod-log-lines pre {
  flex: none;
  margin: 0;
  padding: 14px 16px;
  color: var(--sc-log-text);
  font-family: var(--sc-log-mono) !important;
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  white-space: pre;
  overflow-wrap: normal;
}

.sc-pod-log-panel .sc-pod-log-lines .sc-pod-log-gutter {
  position: sticky;
  left: 0;
  border-right: 1px solid var(--sc-log-border);
  padding-inline: 13px;
  background: var(--sc-log-surface);
  color: var(--sc-log-muted);
  text-align: end;
  user-select: none;
}

/* tabs */
.sc-tabs { display: flex; gap: 4px; margin-bottom: var(--sc-space-4); border-bottom: 1px solid hsl(var(--sc-border)); }
/* Tabs take the control role and the standard action height (48px on coarse
   pointers through the token), like Backstage's own tabs below. */
.sc-tab { appearance: none; background: none; border: none; cursor: pointer; font: inherit;
  display: inline-flex; align-items: center; min-height: var(--sc-button-height); box-sizing: border-box;
  padding: 0 var(--sc-space-4); color: hsl(var(--sc-muted-fg)); font-weight: var(--sc-font-weight-semibold);
  font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line);
  border-bottom: 2px solid transparent; margin-bottom: -1px; }
.bui-Tab { min-height: var(--sc-button-height); box-sizing: border-box; }
.bui-HeaderNavItem { display: inline-flex; align-items: center; min-height: var(--sc-button-height); box-sizing: border-box; }
/* Backstage's About card labels are 10px h2s from an anonymous makeStyles
   class; the supporting role is the smallest the scale allows. */
#platform-page-content :is([class*="MuiCardContent-root"], .bui-CardBody) [class*="MuiTypography-h2"] { font-size: var(--sc-type-support-size) !important; line-height: var(--sc-type-support-line) !important; }
.sc-tab:hover { color: hsl(var(--sc-fg)); }
.sc-tab.active { color: hsl(var(--sc-primary)); border-bottom-color: hsl(var(--sc-primary)); }
/* Request queues are URL-backed navigation. */
.sc-request-queues { flex-wrap: wrap; }
.sc-request-queues .sc-tab { text-decoration: none; }
.sc-request-queues .sc-tab:hover { background: hsl(var(--sc-accent)); }
.sc-request-queues .sc-tab.active:not(.sc-tab-cleanup) { color: hsl(var(--sc-fg)); }
.sc-request-back { display: inline-block; margin-bottom: 16px; }
.sc-request-back:not(.sc-template-return) + .sc-header {
  flex-wrap: wrap;
  gap: 14px 24px;
}
.sc-request-back:not(.sc-template-return) + .sc-header > :first-child {
  flex: 1 1 min(100%, 24rem);
  min-inline-size: 0;
  overflow-wrap: anywhere;
}
.sc-request-back:not(.sc-template-return) + .sc-header > .sc-row {
  min-inline-size: 0;
  max-inline-size: 100%;
}
.sc-request-back:not(.sc-template-return) + .sc-header .sc-sub {
  margin-block-start: 8px;
  line-height: var(--sc-type-body-line);
}
.sc-page:has(> .sc-request-queues) .sc-header { flex-wrap: wrap; }
@media (max-width: 600px) {
  .sc-page:has(> :is(.sc-request-queues, .sc-request-back)) { padding: 16px; }
  .sc-request-queues .sc-tab { padding-inline: 8px; }
  .sc-page:has(> .sc-request-queues) .sc-header > .sc-row,
  .sc-request-create { width: 100%; }
  .sc-request-head-actions { justify-content: flex-start; }
  .sc-cleanup-confirm-list li { align-items: flex-start; flex-direction: column; }
}
/* filter/sort toolbar */
.sc-toolbar { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; align-items: center; }
.sc-toolbar .sc-input { width: auto; flex: 1 1 220px; min-width: 180px; }
.sc-toolbar .sc-select { width: auto; min-width: 150px; }
/* Compact variant, for a select that sits in a card header beside a title. */
/* collapsible JSON viewer */
.sc-json { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.sc-json-bar { display: flex; gap: 8px; flex-wrap: wrap; }
/* In a narrow column the bar wraps whole buttons, never their labels. */
.sc-json-bar .sc-btn { white-space: nowrap; }
/* min-width:0 is what makes overflow-x actually engage. A flex or grid item
   defaults to min-width:auto, so one long unbreakable line grows the item
   instead of scrolling inside it, and an ancestor clips it at the window edge —
   which is how a param carrying a dumped JSON payload disappeared off-screen
   with no scrollbar to reach it. */
.sc-json-body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: var(--sc-type-support-size);
  line-height: var(--sc-type-support-line); background: hsl(var(--sc-muted) / .4); border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius); padding: 12px 14px; overflow-x: auto;
  min-width: 0; max-width: 100%; }
.sc-json-children { padding-inline-start: 16px; border-inline-start: 1px solid hsl(var(--sc-border)); margin-inline-start: 4px;
  min-width: 0; }
/* Structure stays on one line so the tree still reads as a tree; a long scalar
   wraps, because a serialised payload is one unbroken token that no amount of
   horizontal scrolling makes readable. */
.sc-json-row { white-space: nowrap; min-width: 0; }
.sc-json-string, .sc-json-number { white-space: pre-wrap; overflow-wrap: anywhere; }
.sc-json-toggle { cursor: pointer; border-radius: var(--sc-radius);
  /* A 24px target without spacing the tree out: the padding grows the hit
     area and the negative margin gives the space back. */
  padding-block: 4px; margin-block: -4px; }
.sc-json-toggle:hover { background: hsl(var(--sc-primary) / .08); }
.sc-json-chevron { display: inline-block; width: 14px; color: hsl(var(--sc-muted-fg)); }
.sc-json-key { color: hsl(var(--sc-fg)); font-weight: var(--sc-font-weight-semibold); }
.sc-json-punc, .sc-json-collapsed { color: hsl(var(--sc-muted-fg)); }
.sc-json-string { color: hsl(152 42% 34%); }
.sc-json-number { color: hsl(217 60% 50%); }
/* Light-mode value colours are darkened to 4.5:1 on the tree's surface. */
.sc-json-boolean { color: hsl(280 50% 53%); }
.sc-json-null { color: hsl(var(--sc-muted-fg)); font-style: italic; }
.sc-dark .sc-json-string { color: hsl(152 45% 60%); }
.sc-dark .sc-json-number { color: hsl(217 70% 70%); }
.sc-dark .sc-json-boolean { color: hsl(280 60% 72%); }
/* A string that is itself a JSON document keeps its quotes and takes the string
   colour on its braces, so the subtree reads as "a string containing this"
   rather than as a real nested object. The difference decides what the workflow
   receives: a string param arrives escaped where an object arrives clean. */
.sc-json-embedded > .sc-json-row > .sc-json-punc,
.sc-json-embedded > .sc-json-row > .sc-json-collapsed { color: hsl(152 42% 34%); }
:root.sc-dark .sc-json-embedded > .sc-json-row > .sc-json-punc,
:root.sc-dark .sc-json-embedded > .sc-json-row > .sc-json-collapsed { color: hsl(152 45% 60%); }

/* [flare] Approval progress: cells plus the literal count. A bar alone says
   "some of it is done"; the number says which. */
.sc-approvals { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.sc-approvals-bar { display: flex; gap: 3px; }
.sc-approvals-cell { width: 18px; height: 14px;
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  background: hsl(var(--sc-muted)); }
.sc-approvals-cell.filled { background: hsl(var(--sc-primary));
  border-color: hsl(var(--sc-primary)); }
.sc-approvals-count { font-family: var(--sc-font-ui); font-size: var(--sc-type-support-size);
  color: hsl(var(--sc-muted-fg)); }

/* [flare] Empty states are panels, not stray sentences. The bobbing sprite
   already had a rule here and no component to hang it on. */
.sc-empty { display: flex; flex-direction: column; align-items: center; gap: 6px;
  padding: 22px 16px; text-align: center;
  border: var(--sc-border-w) dashed hsl(var(--sc-border));
  border-radius: var(--sc-radius); color: hsl(var(--sc-muted-fg)); }
/* The rects need the colour too, not just the svg: fill="currentColor" resolves
   per element, and the global .sc * rule gives each rect its own dark colour. */
.sc-empty .sc-state-ic, .sc-empty .sc-state-ic * {
  color: hsl(var(--sc-primary)); }
/* 32px = 2x the 16px sprite. 24px was 1.5x, which only looks right where the
   device pixel ratio is even: at dpr 2 it lands on 3 device pixels per sprite
   pixel, but at dpr 1 it is 1.5 and crispEdges rounds alternate columns to 1px
   and 2px — a visibly lopsided sprite on any non-retina screen. Keep every
   size an integer multiple of SPRITE_SIZE. */
.sc-empty .sc-state-ic { width: 32px; height: 32px; }
.sc-empty-title { font-family: var(--sc-font-ui); text-transform: none;
  font-size: var(--sc-type-control-size); color: hsl(var(--sc-fg)); }
.sc-empty-hint { font-size: var(--sc-type-support-size); max-width: 32ch; }

/* [maintenance] The pause screen fills the content area instead of sitting as
   a short card under the header — it is the whole answer to "can I file a
   request right now", not a notice pinned above something else. Centred in
   what is left of the viewport after Backstage's own header and padding. */
.sc-maint { display: grid; place-items: center; min-height: calc(100vh - 220px);
  padding: 24px 0; }
.sc-maint-card { width: 100%; max-width: 560px; }
.sc-maint-empty { gap: 14px; padding: 44px 28px; border-style: solid; }
.sc-maint-empty .sc-empty-title { font-size: var(--sc-type-body-size); letter-spacing: normal; }
/* The Hebrew line is the punchline, so it carries the weight the title would
   in an ordinary empty state. */
.sc-maint-empty [lang="he"] { font-size: var(--sc-type-section-size); color: hsl(var(--sc-fg)); }

/* The shared artwork keeps its sculpted light and shadow while the accent
   supplies its hue. Isolate the brand tile from the surrounding page. */
.sc-pluto { width: 168px; height: 168px; flex: 0 0 auto;
  border-radius: var(--sc-radius); background: hsl(var(--sc-primary)); isolation: isolate; }
.sc-pluto-disc { width: 100%; height: 100%; display: block; }
.sc-pluto-icon { display: block; object-fit: contain;
  clip-path: inset(2% round 20%); mix-blend-mode: luminosity; }
.sc-nav-mark, .sc-login-mark, .platform-ai-brand-tile { isolation: isolate; }
.sc-nav-mark img.sc-pluto-icon, .sc-login-mark img.sc-pluto-icon,
.platform-ai-brand-tile img.sc-pluto-icon { width: calc(100% - 2px); height: calc(100% - 2px); }
/* Pluto. A photograph keeps colours of its own — it is a photograph's
   subject, not a themed surface — but everything laid over it answers to the
   scheme. image-rendering: pixelated is what makes a real photo belong in an
   8-bit interface: the 72px source is drawn back up on the same chunky grid
   the sprites live on, so no rule has to fake a texture. */
.sc-pluto-home { position: relative; width: 168px; height: 168px; flex: 0 0 auto; }
.sc-pluto-home .sc-pluto-disc { width: 100%; height: 100%; display: block;
  image-rendering: pixelated; }
/* Keep the scanline layer clipped to
   the disc. Texture, not motion, so it survives reduced-motion. */
.sc-pluto-home::after { content: ''; position: absolute; inset: 0; border-radius: 50%;
  pointer-events: none;
  background: repeating-linear-gradient(0deg,
    hsl(var(--sc-fg) / .05) 0 1px, transparent 1px 3px); }
.sc-pluto-glyph { position: absolute; inset: 0; width: 100%; height: 100%;
  fill: hsl(var(--sc-primary));
  /* A hairline keyline, not the 2.5 the blockier fork carried: these blades
     taper to nothing, and a fat outline blunts the tips into blobs. The halo
     is what actually separates the mark from the photograph behind it. */
  stroke: hsl(var(--sc-bg)); stroke-width: 1.2; stroke-linejoin: round;
  filter: drop-shadow(0 0 3px hsl(var(--sc-bg) / .85)); }
/* The home page's decorative cell: no card, no edge, no ground. The planet
   floats in the grid the way the scanline layer floats over the page —
   ornament that the layout flows around rather than a panel holding content.
   Held back so it never competes with the cards it sits beside. */
.sc-pluto-block { display: grid; place-items: center; min-height: 200px;
  opacity: .55; pointer-events: none; }

/* [suspend] The mid-workflow approval gate. Yellow edge, matching the node in
   the graph and the request badge: one signal, three places. */
.sc-suspend { border-inline-start: 3px solid hsl(var(--sc-warning));
  padding-inline-start: 12px; margin-bottom: 14px; }
.sc-suspend-step { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.sc-suspend-msg { margin: 0 0 10px; color: hsl(var(--sc-muted-fg)); font-size: var(--sc-type-control-size); }
.sc-suspend-inputs { margin-bottom: 12px; }
.sc-req { color: hsl(var(--sc-warning)); }
.sc-help { margin: 4px 0 10px; font-size: var(--sc-type-control-size); color: hsl(var(--sc-muted-fg)); }

/* [quickstart] A dialogue box in the corner, not a modal per step: the point
   is to show people the app, and a modal hides the app. The ring is drawn as a
   fixed overlay so it can sit over anything without the page needing to know. */
.sc-qs { position: fixed; inset: 0; z-index: var(--sc-z-tour); pointer-events: none; }
.sc-qs-ring { position: fixed; border: 3px solid hsl(var(--sc-primary));
  border-radius: var(--sc-radius); pointer-events: none;
  /* The dim is the ring's own shadow, so there is one element and no gap
     between the cut-out and the overlay to line up. */
  box-shadow: 0 0 0 9999px hsl(var(--sc-fg) / .45); }
.sc-qs-box { position: fixed; inset-inline-end: 18px; bottom: 18px; width: 320px;
  pointer-events: auto; padding: 14px 16px 12px;
  background: hsl(var(--sc-card)); border-radius: var(--sc-radius);
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  box-shadow:
    0 0 0 2px hsl(var(--sc-card)),
    0 0 0 4px hsl(var(--sc-fg) / .85),
    var(--sc-shadow); }
/* The picker docks bottom-LEFT now, so the tour box no longer has to clear it.
   A dragged picker can still be anywhere, which is what needsFlip handles. */
/* …and when even that is not enough — the picker is draggable, so it can be
   parked exactly here — the box moves to the opposite end rather than sitting
   on top of the element it is describing. Decided in Quickstart.tsx from the
   measured rects, because no fixed offset can cover an element that moves. */
.sc-qs-box-top { top: 18px; bottom: auto; }
.sc-qs-count { font-family: var(--sc-font-ui); font-size: var(--sc-type-support-size);
  color: hsl(var(--sc-muted-fg)); }
.sc-qs-title { font-family: var(--sc-font-ui); text-transform: none;
  font-size: var(--sc-type-control-size); margin: 4px 0 8px; color: hsl(var(--sc-fg)); }
.sc-qs-body { font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); margin: 0 0 12px;
  color: hsl(var(--sc-muted-fg)); }
.sc-qs-actions { justify-content: flex-end; gap: 6px; }
/* The continue marker every dialogue box in this app carries. */
.sc-qs-box::after { content: '\\25BC' / ''; position: absolute;
  inset-inline-end: 8px; bottom: 2px; font-size: var(--sc-type-support-size); color: hsl(var(--sc-primary)); }

/* [xp] Workflow progress as an experience bar: a rupee, a track, and the count
   beside it. The count is the same done/total the fill is drawn from, so the
   decoration can never claim progress the workflow has not made. */
.sc-request-checkpoints {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0 0 14px;
  padding: 13px 8px;
  list-style: none;
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius);
  background: hsl(var(--sc-card));
}
.sc-request-checkpoints > li {
  position: relative;
  display: grid;
  align-content: start;
  justify-items: center;
  gap: 4px;
  padding-inline: 3px;
  font-size: var(--sc-type-control-size);
  text-align: center;
  line-height: var(--sc-type-control-line);
  overflow-wrap: anywhere;
}
.sc-request-checkpoints > li + li::before {
  content: '';
  position: absolute;
  inset-block-start: 13px;
  inset-inline-start: -50%;
  inline-size: 100%;
  border-block-start: 1px solid hsl(var(--sc-border));
}
.sc .sc-request-checkpoint-node {
  z-index: var(--sc-z-elevated);
  display: grid;
  place-items: center;
  inline-size: 28px;
  block-size: 28px;
  border-radius: 6px;
  border: 1px solid hsl(var(--sc-border));
  background: hsl(var(--sc-card));
  color: hsl(var(--sc-muted-fg));
  font-weight: var(--sc-font-weight-bold);
  font-variant-numeric: tabular-nums;
}
.sc .sc-request-checkpoint-label { font-weight: var(--sc-font-weight-strong); }
.sc .sc-request-checkpoint-spinner {
  display: none; inline-size: 14px; block-size: 14px; border-radius: 50%;
  border: 2px solid currentColor; border-block-start-color: transparent;
}
.sc-request-checkpoints [data-checkpoint="reached"]::before { border-color: hsl(var(--sc-primary)); }
.sc .sc-request-checkpoints [data-checkpoint="reached"] .sc-request-checkpoint-node { border-color: hsl(var(--sc-primary)); color: hsl(var(--sc-primary)); }
.sc .sc-request-checkpoints [aria-current] .sc-request-checkpoint-node {
  border-color: hsl(var(--sc-primary));
  background: hsl(var(--sc-primary));
  color: hsl(var(--sc-primary-fg));
}
.sc .sc-request-checkpoint-state { color: hsl(var(--sc-primary)); font-size: var(--sc-type-support-size); font-weight: var(--sc-font-weight-bold); }
.sc [data-checkpoint="waiting"] .sc-request-checkpoint-state { color: hsl(var(--sc-on-warning)); }
.sc [data-checkpoint="stopped"] .sc-request-checkpoint-state { color: hsl(var(--sc-on-destructive)); }
.sc [data-checkpoint="success"] .sc-request-checkpoint-state { color: hsl(var(--sc-on-success)); }

.sc-xp { display: flex; align-items: center; gap: 10px; margin-bottom: 14px;
  position: relative; }
.sc-xp-rupee { width: 18px; height: 18px; flex: 0 0 auto;
  color: hsl(var(--sc-fg) / .8); }
.sc-xp-track { flex: 1 1 auto; height: 14px; overflow: hidden;
  background: hsl(var(--sc-muted));
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius-sm); }
/* The fill takes its colour from the run, not from the picked accent: yellow
   while it works, green when it lands, red when it does not. Those three read
   the same in every scheme, which is the whole point — a bar that is violet on
   Tuesday and amber on Wednesday tells you nothing at a glance.
   --sc-xp-tone is set per state below; the cell pattern is written once. */
.sc-xp-fill { position: relative; height: 100%;
  background: hsl(var(--sc-xp-tone));
  background-image: repeating-linear-gradient(90deg,
    hsl(var(--sc-xp-tone)) 0 6px, hsl(var(--sc-xp-tone) / .72) 6px 12px); }
.sc-xp-running { --sc-xp-tone: var(--sc-warning); }
.sc-xp-done { --sc-xp-tone: var(--sc-success); }
.sc-xp-failed { --sc-xp-tone: var(--sc-destructive); }
/* Ink on yellow: the creatures are white on the accent bar, which vanishes
   against warning. */
.sc-xp-running .sc-xp-creep { color: hsl(var(--sc-fg) / .75); }
.sc-xp-running .sc-xp-count { color: hsl(var(--sc-on-warning)); }
.sc-xp-failed .sc-xp-count { color: hsl(var(--sc-on-destructive)); }
.sc-xp-done .sc-xp-count { color: hsl(var(--sc-on-success)); }
.sc-xp-count { font-family: var(--sc-font-ui); font-size: var(--sc-type-support-size);
  color: hsl(var(--sc-muted-fg)); flex: 0 0 auto; }
/* The creatures live inside the fill, so their run is bounded by real
   progress rather than by the width of the card. */
.sc-xp-creep { position: absolute; bottom: 1px; width: 8px; height: 8px;
  color: hsl(var(--sc-primary-fg) / .9); }
.sc-xp-creep svg { width: 8px; height: 8px; display: block; }
/* One frame at a time; both are rendered so the swap costs nothing. */
.sc-creep-b { display: none; }
.sc-xp-dots { display: inline-block; width: 1.6em; text-align: start; }
.sc-xp-banner { position: absolute; inset-inline-end: 0; top: -18px;
  font-family: var(--sc-font-ui); font-size: var(--sc-type-support-size);
  color: hsl(var(--sc-primary)); }
.sc-xp-gameover .sc-xp-banner { color: hsl(var(--sc-destructive)); }
.sc-xp-levelup .sc-xp-banner { color: hsl(var(--sc-success)); }

/* [flare] The tour button.
   Hover is the sidebar's own selected treatment — a muted wash of the picked
   accent — so selection looks the same wherever it happens. */
.sc-tour { position: relative; overflow: visible; }
/* Shared with any button that should light up in the picked accent on hover —
   the same treatment the sidebar uses for selection, so "this is the one you
   are about to act on" looks identical wherever it happens. */
.sc-tour:hover:not(:disabled), .sc-tour:focus-visible,
.sc-btn-accent:hover:not(:disabled), .sc-btn-accent:focus-visible {
  background: hsl(var(--sc-primary) / .10);
  border-color: hsl(var(--sc-primary) / .45);
  color: hsl(var(--sc-primary));
}
/* Six sparkles around the button, hidden until it is hovered. Absolutely
   positioned so they never affect the button's own size. */
.sc-tour-stars { position: absolute; inset: -8px; pointer-events: none; }
/* The rects need the colour too, not just the svg: fill="currentColor"
   resolves per element and the global .sc * rule hands each rect its own. */
.sc-tour-star, .sc-tour-star * { color: hsl(var(--sc-primary)); }
.sc-tour-star { position: absolute; width: 8px; height: 8px; opacity: 0; }
.sc-tour-star-0 { top: 0; left: 6px; }
.sc-tour-star-1 { top: -2px; left: 46%; }
.sc-tour-star-2 { top: 4px; right: 8px; }
.sc-tour-star-3 { bottom: 0; left: 18px; }
.sc-tour-star-4 { bottom: -2px; left: 58%; }
.sc-tour-star-5 { bottom: 5px; right: 4px; }
/* Without motion they simply appear: still stars, not a smudge. */
.sc-tour:hover .sc-tour-star, .sc-tour:focus-visible .sc-tour-star { opacity: 1; }

/* success notice (e.g. created-resource link) */
.sc-notice { padding: 10px 14px; border-radius: var(--sc-radius); font-weight: var(--sc-font-weight-medium);
  --sc-cell: hsl(var(--sc-success) / .26);
  background-color: transparent;
  background-image: repeating-conic-gradient(var(--sc-cell) 0% 25%, transparent 0% 50%);
  background-size: 4px 4px;
  color: hsl(var(--sc-on-success));
  border: 1px solid hsl(var(--sc-success) / .45); }
/* Same shelf, other outcome. The text colour is stated for both schemes rather
   than inherited: the success notice above fixes one colour, which only reads
   on a light background. */
.sc-notice-fail { --sc-cell: hsl(var(--sc-destructive) / .26);
  color: hsl(0 62% 28%);
  border-color: hsl(var(--sc-destructive) / .45); }
:root.sc-dark .sc-notice-fail { color: hsl(0 75% 80%); }

/* login gate */
/* The sign-in screen is one viewport and does not scroll. min-height alone was
   not that: whatever the app shell contributed sat on top of the 100vh, the
   document grew past the fold, and the last element in the card — the scheme
   picker — ended up below it. It read as a missing picker rather than an
   off-screen one, which is the worst kind of layout bug: nothing is hidden, so
   nothing looks wrong in the markup.
   dvh rather than vh because on mobile a collapsing URL bar makes vh taller
   than what is actually on screen, which is the same bug with a different
   trigger. Each is declared twice, vh first: a browser without dvh drops that
   declaration entirely, and without the fallback beneath it the wrapper would
   be left with no height at all — worse than the bug being fixed. The inner overflow is the safety valve: on a viewport too short for
   the card the card scrolls, never the page, and nothing is clipped away. */
.sc-login { height: 100vh; height: 100dvh; min-height: 100vh; min-height: 100dvh; overflow-y: auto;
  display: flex; align-items: center; justify-content: center;
  background: hsl(var(--sc-bg)); padding: 24px; }
.sc-login-card { width: 360px; max-width: 100%; padding: 36px 32px; text-align: center;
  background: hsl(var(--sc-card)); border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius); box-shadow: var(--sc-shadow);
  display: flex; flex-direction: column; align-items: center; gap: 6px; }
.sc-login-mark { width: 52px; height: 52px; border-radius: var(--sc-radius); margin-bottom: 8px;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, hsl(var(--sc-primary)), hsl(var(--sc-primary) / .6));
  box-shadow: var(--sc-shadow); }
/* The configured custom image keeps its existing size and colours. */
.sc-login-mark svg, .sc-login-mark img { width: 34px; height: 34px; color: hsl(var(--sc-primary-fg)); object-fit: contain; }
.sc-login-title { font-size: var(--sc-type-section-size); line-height: var(--sc-type-section-line); font-weight: var(--sc-font-weight-strong); letter-spacing: normal; color: hsl(var(--sc-fg)); margin: 0; }
.sc-login-sub { font-size: var(--sc-type-control-size); color: hsl(var(--sc-muted-fg)); margin: 0 0 16px; }
.sc-login-card .sc-btn { width: 100%; }
/* [flare] PRESS START, in pixel type and blinking. The button below it still
   says what it does. */
.sc-press-start { font-family: var(--sc-font-ui); text-transform: none;
  letter-spacing: normal; color: hsl(var(--sc-primary)); }
.sc-login-pick { margin-top: 20px; padding-top: 18px; border-top: 1px solid hsl(var(--sc-border)); width: 100%;
  display: flex; justify-content: center; }

.sc-table tr:last-child td { border-bottom: none; }
/* Hover is a dither too, so the selected row reads as a filled cell block
   rather than a soft tint. Row text is --sc-fg, so contrast is unaffected. */
/* Rows sit on the card, not on the page. The catalog's table shipped its rows
   at the page background — rgb(15,14,21) inside a card of rgb(20,18,26) —
   which reads as a foreign band laid inside the panel rather than as part of
   it. The stripe stays, because it is what lets the eye track a wide row, but
   it is a hair of the muted token over the card instead of a different colour
   altogether. */
[class*="MuiTableRow-root"],
[class*="MuiTableBody-root"] [class*="MuiTableRow-root"] {
  background-color: transparent !important;
}
.sc-table tbody tr:nth-child(even),
[class*="MuiTableBody-root"] [class*="MuiTableRow-root"]:nth-child(even) {
  background-color: hsl(var(--sc-muted) / .3) !important;
}
.sc-table tbody tr:hover {
  background-image: repeating-conic-gradient(
    hsl(var(--sc-primary) / .16) 0% 25%, transparent 0% 50%);
  background-size: 4px 4px;
}
/* [flare] Rows select the way a menu does: a cursor in the margin rather than a
   wash alone. The gutter is reserved on every row whether or not the cursor is
   in it — a 12px reflow under the pointer is worse than no cursor at all. */
.sc-table tbody td:first-child,
.MuiTableBody-root .MuiTableCell-root:first-child { padding-inline-start: 24px; position: relative; }
.sc-table tbody tr:hover td:first-child::before,
.sc-table tbody tr:focus-within td:first-child::before,
.MuiTableBody-root .MuiTableRow-root:hover .MuiTableCell-root:first-child::before,
.MuiTableBody-root .MuiTableRow-root:focus-within .MuiTableCell-root:first-child::before {
  content: '\\25B6' / '';
  position: absolute; inset-inline-start: 7px; top: 50%; transform: translateY(-50%);
  font-family: var(--sc-font-ui); font-size: var(--sc-type-support-size);
  color: hsl(var(--sc-primary));
}
:root[dir="rtl"] .sc-table tbody tr:hover td:first-child::before,
:root[dir="rtl"] .sc-table tbody tr:focus-within td:first-child::before,
:root[dir="rtl"] .MuiTableBody-root .MuiTableRow-root:hover .MuiTableCell-root:first-child::before,
:root[dir="rtl"] .MuiTableBody-root .MuiTableRow-root:focus-within .MuiTableCell-root:first-child::before {
  content: '\\25C0' / '';
}

/* input.
   A field takes the ground of whatever it is sitting on, so it names no ground
   token at all. These declared --sc-bg while every one of them is mounted on a
   card or a toolbar, which is --sc-card: measured on the built app, the two
   differed in 9 of the 11 modes, and the two that agreed did so only because
   they happen to set both tokens to the same white. Transparent is correct in
   every mode by construction — there is no second token left to disagree — and
   it is what the catalog and search fields already do. The edge, the radius
   and the focus ring are what make it read as a field. */
.sc-input { min-height: var(--sc-button-height); width: 100%; padding: 6px var(--sc-field-x); font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line); border-radius: var(--sc-radius-sm);
  border: var(--sc-border-w) solid hsl(var(--sc-input));
  background: var(--sc-input-bg); color: hsl(var(--sc-fg)); outline: none; font-family: inherit; }
.sc-input.sc-input-sm { min-height: var(--sc-button-compact-height); padding: 2px 8px; }
.sc-select { min-height: var(--sc-button-height); width: 100%; padding: 6px var(--sc-field-x); font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line); border-radius: var(--sc-radius-sm);
  border: var(--sc-border-w) solid hsl(var(--sc-input)); background: var(--sc-input-bg);
  color: hsl(var(--sc-fg)); outline: none; font-family: inherit; }
.sc-select option { background: hsl(var(--sc-card)); color: hsl(var(--sc-fg)); }
.sc-select.sc-select-sm { min-height: var(--sc-button-compact-height); padding-block: 2px; padding-inline: 8px 26px; }
.sc-input:focus, .sc-select:focus { border-color: hsl(var(--sc-ring)); box-shadow: none; }
.sc-input:focus-visible, .sc-select:focus-visible { border-color: hsl(var(--sc-ring)); outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; box-shadow: none; }
.sc-input:disabled, .sc-select:disabled { opacity: .55; cursor: not-allowed; background: hsl(var(--sc-muted) / .5); }
.sc-input[readonly], .sc-textarea[readonly] { background: hsl(var(--sc-muted) / .45); border-style: dashed; }
.sc-input[aria-invalid="true"], .sc-select[aria-invalid="true"] { border-color: hsl(var(--sc-destructive)); }
.sc-secret-toggle {
  display: inline-grid;
  width: var(--sc-button-height);
  height: var(--sc-button-height);
  flex: 0 0 var(--sc-button-height);
  place-items: center;
  padding: 0;
  border: var(--sc-border-w) solid hsl(var(--sc-input));
  border-radius: var(--sc-radius-sm);
  background: hsl(var(--sc-card));
  color: hsl(var(--sc-fg));
  box-shadow: var(--sc-button-secondary-shadow);
  cursor: pointer;
}
.sc-secret-toggle svg { width: var(--sc-button-icon-size); height: var(--sc-button-icon-size); }
.sc-secret-toggle:hover { border-color: hsl(var(--sc-primary) / .7); background: hsl(var(--sc-accent)); }
.sc-secret-toggle:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-textarea { height: auto; min-height: 96px; padding: 8px var(--sc-field-x); line-height: var(--sc-type-body-line);
  font-family: var(--sc-font-ui); resize: vertical; }
.sc-textarea.sc-textarea-mono { font-family: var(--sc-font-mono, ui-monospace, monospace); }
.sc-label { font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line); font-weight: var(--sc-font-weight-semibold); color: hsl(var(--sc-fg)); display: block; margin-bottom: var(--sc-space-2); }
.sc-required { color: hsl(var(--sc-on-destructive)); margin-inline-start: 3px; }
.sc-field { margin-bottom: var(--sc-space-4); }
.sc-field-hint { font-size: var(--sc-type-support-size); line-height: var(--sc-type-support-line); color: hsl(var(--sc-muted-fg)); margin-top: 4px; }
.sc-fieldset { border: 0; margin: 0 0 var(--sc-space-4); padding: 0; min-width: 0; }
.sc-fieldset-hint { margin-top: -4px; margin-bottom: var(--sc-space-2); }
.sc-checkbox { display: inline-flex; align-items: flex-start; gap: 8px; cursor: pointer; font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line); min-height: 24px; color: hsl(var(--sc-fg)); }
.sc-checkbox input[type="checkbox"] { margin: 4px 0 0; width: 16px; height: 16px; accent-color: hsl(var(--sc-primary)); flex: 0 0 auto; cursor: pointer; }
.sc-checkbox input[type="checkbox"]:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-checkbox-copy { display: flex; flex-direction: column; min-width: 0; }
.sc-link { color: hsl(var(--sc-primary)); text-decoration: none; font-weight: var(--sc-font-weight-medium); }
.sc-link:hover { text-decoration: underline; }
.sc-muted { color: hsl(var(--sc-muted-fg)); }
.sc-row { display: flex; align-items: center; gap: 8px; }
/* A row whose button sits beside prose: on narrow screens the prose wraps
   below instead of squeezing the button onto several lines. */
.sc-row-wrap { flex-wrap: wrap; }
.sc-row-wrap > .sc-btn { flex: 0 0 auto; }
.sc-catalog-picker-mode { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sc-space-2) 12px; margin: 0 0 var(--sc-space-2); font-size: var(--sc-type-control-size); }
.sc-catalog-picker-mode__switch { display: inline-flex; align-items: center; gap: var(--sc-button-gap); min-height: var(--sc-button-height); padding-block: 4px; padding-inline: 0 12px; border: var(--sc-border-w) solid transparent; border-radius: var(--sc-radius-sm); background: transparent; color: hsl(var(--sc-fg)); font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line); font-weight: var(--sc-font-weight-semibold); cursor: pointer; }
.sc-catalog-picker-mode__switch:hover:not(:disabled) { border-color: hsl(var(--sc-border)); background: hsl(var(--sc-accent)); padding-inline-start: 8px; }
.sc-catalog-picker-mode__switch:disabled { opacity: .5; cursor: not-allowed; }
.sc-label-row { margin-bottom: var(--sc-space-2); }
.sc-label-row > .sc-label { margin-bottom: 0; }
.sc-catalog-picker-mode__switch:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-catalog-picker-mode__track { display: inline-flex; align-items: center; width: 34px; height: 20px; padding: 2px; border: 1px solid hsl(var(--sc-input)); border-radius: 999px; background: hsl(var(--sc-muted)); transition: background-color 120ms ease; }
.sc-catalog-picker-mode__switch[aria-checked="true"] .sc-catalog-picker-mode__track { background: hsl(var(--sc-primary)); border-color: hsl(var(--sc-primary)); }
.sc-catalog-picker-mode__thumb { width: 14px; height: 14px; border-radius: 50%; background: hsl(var(--sc-card)); transform: translateX(0); transition: transform 120ms ease; }
.sc-catalog-picker-mode__switch[aria-checked="true"] .sc-catalog-picker-mode__thumb { transform: translateX(14px); }
:root[dir="rtl"] .sc-catalog-picker-mode__switch[aria-checked="true"] .sc-catalog-picker-mode__thumb { transform: translateX(-14px); }
@media (prefers-reduced-motion: reduce) {
  .sc-catalog-picker-mode__track,
  .sc-catalog-picker-mode__thumb { transition: none; }
}
/* The graph filters put a bare <input type="checkbox"> in a .sc-row, which
   renders the OS's own blue tick beside nine themed potions. accent-color is
   the whole fix — repainting the box by hand costs an appearance: none and a
   hand-drawn tick, and the native control is already the right shape.
   ponytail: the sibling <select> needs nothing — GraphDirection already gives
   it .sc-select, which is the token ground/border/radius this would add. */
.sc-row input[type="checkbox"] { accent-color: hsl(var(--sc-primary)); }
.sc-kv { display: grid; grid-template-columns: 140px 1fr; gap: var(--sc-space-2) var(--sc-space-4); font-size: var(--sc-type-body-size); }
/* On phones the 140px label column left values ~120px, breaking even a state
   name mid-word; stack label over value instead. */
@media (max-width: 639px) {
  .sc-kv { grid-template-columns: minmax(0, 1fr); row-gap: 0; }
  .sc-kv dd { margin-block-end: var(--sc-space-2); }
}
.sc-kv dt { color: hsl(var(--sc-muted-fg)); }
/* min-width:0 so a long value scrolls inside its own cell. A grid item defaults
   to min-width:auto, so one unbreakable line widens the whole column and the
   card clips it at the window edge instead. */
.sc-kv dd { margin: 0; color: hsl(var(--sc-fg)); min-width: 0; overflow-wrap: anywhere; }

/* dialog */
.sc-overlay { position: fixed; inset: 0; z-index: var(--sc-z-modal);
  display: flex; align-items: center; justify-content: center; padding: 16px; }
.sc-overlay-backdrop { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0;
  border: 0; background: rgba(0,0,0,.5); cursor: default; }
.sc-overlay-backdrop:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: -4px; }
.sc-dialog { background: hsl(var(--sc-card)); color: hsl(var(--sc-fg));
  position: relative; z-index: var(--sc-z-elevated); border: var(--sc-border-w) solid hsl(var(--sc-border)); border-radius: var(--sc-radius);
  width: min(520px, 92vw); max-height: 88vh; overflow: hidden; box-shadow: 0 16px 40px hsl(0 0% 0% / .22);
  display: flex; flex-direction: column; outline: none; }
:root.sc-dark .sc-dialog { box-shadow: 0 20px 48px hsl(0 0% 0% / .48); }
.sc-dialog-sm { width: min(420px, 92vw); }
.sc-dialog-lg { width: min(760px, 94vw); }
.sc-dialog-h { padding: 20px 24px 16px; display: flex; align-items: center; justify-content: space-between; gap: 16px;
  border-bottom: 1px solid hsl(var(--sc-border) / .7); flex: 0 0 auto; }
.sc-dialog-title { margin: 0; font-family: var(--sc-font-title); font-size: var(--sc-type-section-size); line-height: var(--sc-type-section-line); font-weight: var(--sc-font-weight-strong); color: hsl(var(--sc-fg)); }
.sc-dialog-close { display: inline-grid; place-items: center; width: var(--sc-button-compact-height); height: var(--sc-button-compact-height);
  flex: 0 0 auto; padding: 0; border: var(--sc-border-w) solid transparent; border-radius: var(--sc-radius-sm);
  background: transparent; color: hsl(var(--sc-muted-fg)); cursor: pointer; }
.sc-dialog-close:hover:not(:disabled) { border-color: hsl(var(--sc-border)); background: hsl(var(--sc-accent)); color: hsl(var(--sc-fg)); }
.sc-dialog-close:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-dialog-close:disabled { opacity: .45; cursor: not-allowed; }
.sc-dialog-b { padding: 20px 24px; overflow-y: auto; flex: 1 1 auto; min-height: 0; }
.sc-dialog-f { padding: 16px 24px; border-top: 1px solid hsl(var(--sc-border) / .7); display: flex; justify-content: flex-end; align-items: center; gap: 8px; flex: 0 0 auto; }

/* OAuth re-authentication prompt (replaces Backstage OAuthRequestDialog) */
.sc-oauth-redirect-note { margin: 0 0 16px; font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line); color: hsl(var(--sc-muted-fg)); }
.sc-oauth-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 16px; }
.sc-oauth-item { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; min-width: 0; }
.sc-oauth-item + .sc-oauth-item { padding-block-start: 16px; border-block-start: 1px solid hsl(var(--sc-border) / .5); }
.sc-oauth-icon { width: 40px; height: 40px; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; border-radius: var(--sc-radius-sm); background: hsl(var(--sc-muted)); border: var(--sc-border-w) solid hsl(var(--sc-border)); color: hsl(var(--sc-primary)); }
.sc-oauth-icon:empty { display: none; }
.sc-oauth-icon svg { width: 20px; height: 20px; }
.sc-oauth-copy { flex: 1 1 220px; min-width: 0; text-align: start; }
.sc-oauth-provider { font-size: var(--sc-type-component-size); line-height: var(--sc-type-component-line); font-weight: var(--sc-font-weight-strong); color: hsl(var(--sc-fg)); overflow-wrap: anywhere; }
.sc-oauth-message { margin: 4px 0 0; font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line); color: hsl(var(--sc-muted-fg)); overflow-wrap: anywhere; }
.sc-oauth-action { flex: 0 0 auto; display: flex; align-items: center; }
.sc-oauth-action .sc-btn { white-space: nowrap; }
@media (max-width: 480px) {
  .sc-oauth-action { flex: 1 1 100%; justify-content: flex-end; }
}

/* custom shadcn nav (replaces the Backstage sidebar) */
.sc-nav { position: fixed; inset-block: 0; inset-inline-start: 0; width: var(--sc-nav-w); z-index: var(--sc-z-sidebar);
  background: hsl(var(--sc-card)); border-inline-end: var(--sc-border-w) solid hsl(var(--sc-border));
  display: flex; flex-direction: column; padding: 12px 12px 16px; overflow-x: hidden; }
/* The brand mark and every row icon share one left edge. A row insets its
   content by 2px of transparent border plus 10px of padding, so the brand gets
   the same 12px and the row's own side padding goes to zero rather than being
   added on top of it. Before this the mark sat at 18px and the icons at 24px. */
.sc-nav-top { display: flex; align-items: center; justify-content: space-between; padding: 4px 0 14px; }
.sc-nav-brand { padding-inline-start: 8px; }
.sc-nav-brand { display: flex; align-items: center; gap: 10px; text-decoration: none; min-width: 0; min-height: var(--sc-button-compact-height); }
.sc-nav-mark { width: 26px; height: 26px; border-radius: var(--sc-radius); flex: 0 0 auto;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, hsl(var(--sc-primary)), hsl(var(--sc-primary) / .65));
  box-shadow: var(--sc-shadow); }
.sc-nav-mark svg, .sc-nav-mark img { width: 17px; height: 17px; color: hsl(var(--sc-primary-fg)); object-fit: contain; }
.sc-nav-word { font-weight: var(--sc-font-weight-semibold); font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); letter-spacing: normal; color: hsl(var(--sc-fg)); white-space: nowrap; }
/* The sidebar's collapse control: one 30px square.
   .sc-picker-toggle used to share this rule, back when the picker had a
   separate chevron. It does not any more — the class now marks the equipped
   bottle that opens the tray, which is a .sc-potion and takes that rule's
   geometry. Its border is part of the potion control itself. */
.sc-nav-toggle { flex: 0 0 auto; width: var(--sc-button-height); height: var(--sc-button-height); border-radius: var(--sc-radius-sm); border: var(--sc-border-w) solid hsl(var(--sc-border));
  background: transparent; color: hsl(var(--sc-muted-fg)); cursor: pointer; font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line);
  display: flex; align-items: center; justify-content: center; }
.sc-nav-toggle:hover { border-color: hsl(var(--sc-primary) / .7); background: hsl(var(--sc-accent)); color: hsl(var(--sc-fg)); }
.sc-nav-toggle:focus-visible {
  outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-nav-list { display: flex; flex-direction: column; gap: 2px; }
.sc-nav-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 8px; margin-top: auto; padding-top: 12px; border-top: 1px solid hsl(var(--sc-border) / .45); }
/* Open, the owl ends the button row, away from the screen edge; closed, it is the bottom of the column. */
.sc-nav-credit { display: flex; flex: 0 1 auto; min-width: 0; align-items: center; color: hsl(var(--sc-muted-fg)); }
.sc-ofek-mark { display: block; width: 44px; max-width: 100%; height: auto; }
/* One row at every open width: at the narrowest, the owl gives way instead of wrapping. */
.sc-nav:not(.collapsed) .sc-nav-footer { flex-wrap: nowrap; }
.sc-nav:not(.collapsed) .sc-nav-language, .sc-nav:not(.collapsed) .sc-nav-sign-out { flex-shrink: 0; }
.sc-nav:not(.collapsed) .sc-nav-credit { margin-inline-start: auto; }
.sc-nav.collapsed .sc-ofek-mark { width: var(--sc-button-height); }
.sc-nav-language { display: inline-flex; align-items: center; gap: var(--sc-button-gap); min-height: var(--sc-button-height); padding: 4px 8px; border: var(--sc-border-w) solid hsl(var(--sc-border)); border-radius: var(--sc-radius-sm); background: hsl(var(--sc-card)); color: hsl(var(--sc-fg)); font: inherit; font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line); font-weight: var(--sc-font-weight-semibold); cursor: pointer; box-shadow: var(--sc-button-secondary-shadow); }
.sc-nav-language:hover { border-color: hsl(var(--sc-primary) / .7); background: hsl(var(--sc-accent)); }
.sc-nav-language:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-nav.collapsed .sc-nav-footer { flex-direction: column; align-items: center; }
.sc-nav.collapsed .sc-nav-credit { padding-top: 4px; }
.sc-nav.collapsed .sc-nav-language { justify-content: center; width: 100%; padding-inline: 4px; font-size: var(--sc-type-control-size); }
.sc-nav-sign-out { display: inline-flex; align-items: center; justify-content: center;
  width: var(--sc-button-height); height: var(--sc-button-height); padding: 0; border: var(--sc-border-w) solid hsl(var(--sc-border)); border-radius: var(--sc-radius-sm);
  color: hsl(var(--sc-fg) / .9); background: hsl(var(--sc-card)); box-shadow: 0 1px 2px hsl(var(--sc-fg) / .06); cursor: pointer; line-height: 0; }
.sc-nav-sign-out svg { width: var(--sc-button-icon-size); height: var(--sc-button-icon-size); flex: 0 0 auto; }
.sc-nav-sign-out:hover { border-color: hsl(var(--sc-destructive) / .65); color: hsl(var(--sc-destructive)); background: hsl(var(--sc-destructive) / .08); }
.sc-nav-sign-out:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-nav.collapsed .sc-nav-sign-out { justify-content: center; padding-inline: 0; }
.sc-nav-item { position: relative; display: flex; align-items: center; gap: 11px; padding: 8px 10px; border-radius: var(--sc-radius);
  text-decoration: none; font-size: var(--sc-type-control-size); font-weight: var(--sc-font-weight-medium); transition: background .12s, color .12s; white-space: nowrap; }
.sc-nav-ic { display: flex; align-items: center; color: hsl(var(--sc-muted-fg)); flex: 0 0 auto; }
.sc-nav-ic svg { width: 19px; height: 19px; }
.sc-nav-tx { color: hsl(var(--sc-muted-fg)); overflow: hidden; text-overflow: ellipsis; }
.sc-nav-item:hover { background: hsl(var(--sc-accent)); }
.sc-nav-item:hover .sc-nav-tx, .sc-nav-item:hover .sc-nav-ic { color: hsl(var(--sc-fg)); }
/* Mark the current route with an accent bar and stronger text. */
.sc-nav-item.active { background: hsl(var(--sc-primary) / .10); }
.sc-nav-item.active .sc-nav-tx { color: hsl(var(--sc-fg)); font-weight: var(--sc-font-weight-semibold); }
.sc-nav-item.active .sc-nav-ic { color: hsl(var(--sc-fg)); }
.sc-nav-item.active::before { content: ''; position: absolute; inset-inline-start: 3px; inset-block: 8px; width: 3px;
  border-radius: var(--sc-radius); background: hsl(var(--sc-primary)); }
/* collapsed: icons only */
.sc-nav.collapsed .sc-nav-word, .sc-nav.collapsed .sc-nav-tx { display: none; }
.sc-nav.collapsed .sc-nav-item { justify-content: center; padding: 9px 0; }
/* Collapsed, the brand mark and every nav icon sit in the SAME 26px box,
   centred on the rail — so they share one vertical axis by construction rather
   than by two independent padding sums happening to agree. They did not agree:
   the row kept .sc-nav-top's side padding while the items kept their own, and
   the icons ended up off the logo's centre line. */
.sc-nav.collapsed .sc-nav-brand,
.sc-nav.collapsed .sc-nav-ic {
  width: 26px;
  justify-content: center;
}
/* Remove the brand inset and row border to keep the collapsed rail centered. */
.sc-nav.collapsed .sc-nav-brand { padding-inline-start: 0; }
.sc-nav.collapsed .sc-nav-item { border-inline-start-width: 0; }
/* Collapsed, the brand mark and the toggle stack instead of sitting side by
   side. The arithmetic is why: the rail is 68px, less .sc-nav's 24px of padding
   and .sc-nav-top's 12px leaves a 32px row — and it was being asked to hold a
   26px mark AND a 26px toggle, both flex: 0 0 auto. 52px into 32px overran the
   box and overflow-x: hidden clipped the result, so the two controls appeared
   to sit on top of each other. In a column each is 26px against 44px of width
   and neither has to shrink. */
.sc-nav.collapsed .sc-nav-top {
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding: 4px 0 14px;
}
/* Force the content gutter to match the nav width (hashed SidebarPage class). */
/* Content offset for the fixed nav, and its mobile override, both live in the
   theme (BackstageSidebarPage.styleOverrides.root). */
@media (max-width: 600px) {
  .sc-nav.sc {
    position: static;
    width: 100%;
    padding: 4px 12px 8px;
    border-inline-end: 0;
    border-block-end: var(--sc-border-w) solid hsl(var(--sc-border));
  }
  .sc-nav .sc-nav-top, .sc-nav .sc-nav-resize { display: none; }
  .sc-nav .sc-nav-list { flex-direction: row; overflow-x: auto; padding: 4px; }
  .sc-nav.sc .sc-nav-item { flex: 0 0 auto; min-height: var(--sc-button-height); padding: 8px 10px; }
  .sc-nav.sc .sc-nav-tx { display: block; }
  .sc-nav-footer { position: fixed; inset-inline-end: 12px; bottom: 12px; z-index: var(--sc-z-elevated); margin: 0; padding: 0; border: 0; justify-content: flex-end; }
  .sc-nav-credit { display: none; }
  .sc-nav-language { min-height: var(--sc-button-height); }
  .sc-nav-sign-out { width: var(--sc-button-height); height: var(--sc-button-height); padding: 0; }
  .sc-picker-float { left: 12px; right: auto; bottom: 64px; max-width: calc(100vw - 120px); }
  #platform-page-content { padding-bottom: 72px; }
}

/* color scheme picker */
/* [flare] The colour picker is a potion box: a shelf of bottles, each holding
   its scheme as liquid. The shelf floor is a hard 3px rule the potions stand
   on, so they read as objects placed rather than icons laid out. */
.sc-picker { display: flex; align-items: flex-end; gap: 2px;
  /* The tray is position: absolute and opens against its shelf. The floating
     instance resolves it off .sc-picker-float's fixed placement; the sign-in
     card's has no positioned ancestor at all, so without this the tray escapes
     to the viewport. Harmless for the floating one, which overrides it. */
  position: relative;
  padding: 8px 10px 5px; border-radius: var(--sc-radius);
  background: hsl(var(--sc-card));
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-bottom: 5px solid hsl(var(--sc-fg) / .8);
  /* A floating window, so it takes the command-window frame too. */
  box-shadow:
    0 0 0 2px hsl(var(--sc-card)),
    0 0 0 4px hsl(var(--sc-fg) / .85),
    var(--sc-shadow); }
/* Only the floating instance is pinned to the corner; in the flow it is a
   shelf like any other block, which is how the sign-in card carries one. */
/* Docked above the sidebar footer. The shelf is 190px and the nav is
   resizable from 180px (68px collapsed), so it has to fold rather than
   overhang: CustomNav writes the live width onto --sc-nav-w, so the shelf
   re-flows with the same drag that resizes the nav. The picker sits above
   navigation and below modal surfaces, including when its inventory is open. */
.sc-picker-float { position: fixed; left: 8px; bottom: 135px; z-index: var(--sc-z-fab);
  cursor: grab; touch-action: none;
  max-width: calc(var(--sc-nav-w) - 16px);
  flex-wrap: wrap; justify-content: center; }
.sc-picker-docked { left: auto; inset-inline-start: 12px; bottom: 76px; cursor: default; touch-action: manipulation;
  /* Framed like the footer buttons below it: same size, border, radius and shadow,
     sitting 8px above the footer rule (open footer = 68px from the bottom). */
  box-sizing: border-box; width: var(--sc-button-height); height: var(--sc-button-height); padding: 0;
  align-items: center; justify-content: center;
  border: var(--sc-border-w) solid hsl(var(--sc-border)); border-radius: var(--sc-radius-sm);
  box-shadow: var(--sc-button-secondary-shadow); }
.sc-picker-docked .sc-potion { width: 100%; height: 100%; padding: 5px; }
/* Framed in a button, the equipped bottle's shelf lift would push it off centre;
   2px down centres the drawn bottle (its sprite has empty bottom rows), and the
   stars, which live inside the button, come down with it. Hover still lifts 2px. */
.sc-picker-docked .sc-potion[aria-pressed="true"] { transform: translateY(2px); }
.sc-picker-docked .sc-potion[aria-pressed="true"]:hover { transform: none; }

/* MUI overlays use the same shared slots as Pluto layers. The theme receives
   the matching numeric constants; these variables also cover BUI surfaces
   that expose compatible classes and the CSS custom overlays below. */
[class*="MuiMobileStepper-root"] { z-index: var(--sc-z-stepper) !important; }
[class*="MuiFab-root"] { z-index: var(--sc-z-fab) !important; }
[class*="MuiAppBar-root"] { z-index: var(--sc-z-header) !important; }
[class*="MuiDrawer-root"] { z-index: var(--sc-z-sidebar) !important; }
[class*="MuiDrawer-root"]:is([class*="MuiDrawer-modal"], [class*="MuiModal-root"]) {
  z-index: var(--sc-z-drawer) !important;
}
/* MUI mounts Popover (and Menu) on Modal. Give that root the popover slot. */
[class*="MuiModal-root"]:not(:is([class*="MuiDrawer-root"], [class*="MuiPopover-root"])) {
  z-index: var(--sc-z-modal) !important;
}
[class*="MuiSnackbar-root"] { z-index: var(--sc-z-toast) !important; }
[class*="MuiPopover-root"], [class*="MuiPopper-root"],
[class*="bui-Popover"] { z-index: var(--sc-z-popover) !important; }
[class*="MuiTooltip-popper"], [class*="bui-Tooltip"] { z-index: var(--sc-z-tooltip) !important; }
/* Collapsed, the footer stacks language, sign-out and owl and grows to ~151px;
   the dock keeps the same 8px above its rule. */
:root[data-nav-collapsed='true'] .sc-picker-docked { bottom: 159px; inset-inline-start: 14px; }
/* A movable floating picker drops its corner anchors after a drag, or it would
   be pinned by both edges and stretch instead of move. The docked sidebar
   picker never receives this attribute and stays above its footer. */
:root[data-picker-moved='true'] .sc-picker-float {
  left: auto; bottom: auto; max-width: none; flex-wrap: nowrap; }
/* Hide a movable shelf while the 68px rail is collapsed. The docked sidebar
   picker shows its single equipped bottle in that space. The attribute is set
   by CustomNav because the nav and picker mount in different trees. */
:root[data-nav-collapsed='true']:not([data-picker-moved='true']) .sc-picker-float:not(.sc-picker-docked) {
  display: none; }
/* Never selectable, not just while dragging: the shelf is a row of buttons with
   no text to select, and applying this only after the 4px threshold meant the
   first few pixels of every drag started a text selection instead — which then
   fought the drag for the rest of the gesture. */
.sc-picker-float { -webkit-user-select: none; user-select: none; }
.sc-picker-float[data-dragging='true'] { cursor: grabbing; }
/* The sign-in card has its own shelf under the button, so the corner one would
   be a second identical picker on the same screen. */
:root.sc-signed-out .sc-picker-float { display: none; }
/* The sign-in tray keeps the default upward direction, and that is measured
   rather than assumed. The card is centred, so the bottle sits ~372px down a
   558px viewport: opening up has 372px to work with, opening down has 136px
   and the tray needs 138. Downward was tried and overflowed the fold by 2px.

   The clipping risk that made downward look safer — .sc-login is a scroll
   container, and upward overflow does not extend scrollHeight, so anything
   above the top edge is unreachable — is real but does not bite here, because
   the card is centred rather than pinned to the top. If the card ever moves
   up, re-measure: the direction is a consequence of where the bottle sits, not
   a preference. */

/* Short viewports — a phone in landscape, or a window with devtools docked
   along the bottom. The card is ~352px plus the wrapper's padding, so under
   about 400px of height it no longer fits and the wrapper scrolls it, which
   puts the scheme picker back below the fold. Everything here is trimmed from
   spacing rather than from content: nothing is hidden, the card just stops
   being generous. Saves roughly 100px, which covers landscape down to ~300px. */
@media (max-height: 480px) {
  .sc-login { padding: 12px; }
  .sc-login-card { padding: 20px 24px; gap: 4px; }
  .sc-login-mark { width: 40px; height: 40px; margin-bottom: 4px; }
  .sc-login-mark svg, .sc-login-mark img { width: 26px; height: 26px; }
  .sc-login-sub { margin-bottom: 10px; }
  .sc-login-pick { margin-top: 12px; padding-top: 10px; }
}

/* Same class, second job: while the gate is up the document itself must not
   scroll. .sc-login already fills the viewport and scrolls internally when it
   has to, so a scrollbar on the page can only mean something is pushing past
   the fold — and what falls off the bottom is the picker. */
:root.sc-signed-out, :root.sc-signed-out body { height: 100%; overflow: hidden; }

/* Shut, the shelf carries one bottle and its two controls, and must never fold
   that to a second row. There is no transition on the collapse: it swaps one
   child for eleven rather than animating a width, so the correct amount of
   motion is none. */

/* Each bottle sits in its own slot on the shelf. Positioned, so the sparkles
   on the equipped one have something to anchor to. */
.sc-potion { position: relative; width: var(--sc-button-compact-height); height: var(--sc-button-compact-height); padding: 3px; cursor: pointer;
  background: none; border: none; line-height: 0;
  color: hsl(var(--sc-fg) / .85); }
/* The sprite is decoration inside the button, and an svg child will otherwise
   take the click for itself — the button is the target, always. */
.sc-potion svg { width: 100%; height: 100%; display: block; pointer-events: none; }
/* Picking one lifts it off the shelf — the same 2px the buttons press by,
   in the other direction. */
.sc-potion:hover { transform: translateY(-2px); }
.sc-potion[aria-pressed="true"] { transform: translateY(-3px); }
.sc-potion[aria-pressed="true"] svg {
  /* The chosen bottle is the only one that glows, and the glow is its own
     liquid colour rather than the accent — which is the same thing here. */
  filter: drop-shadow(0 0 3px hsl(var(--sc-primary)));
}
.sc-potion:focus-visible { outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px; }
/* [flare] The equipped bottle sparkles while the shelf is shut — the same
   PixelStar sprite the tour button bursts with, not a second technique.
   Written after the two .sc-potion svg rules above and at matching specificity
   on purpose: those size every sprite in the button to fill it and hand the
   chosen one a drop-shadow, and a 6px star wants neither. */
.sc-potion .sc-potion-stars { position: absolute; inset: -5px; pointer-events: none; }
.sc-potion .sc-potion-stars svg { position: absolute; display: block;
  width: 6px; height: 6px; filter: none;
  color: hsl(var(--sc-primary));
  /* Lit is the static default. Motion may take the star away and put it back;
     it may not be what makes it appear. */
  opacity: 1; }
.sc-potion-star-0 { top: 0; left: -2px; }
.sc-potion-star-1 { top: 32%; right: -2px; }
.sc-potion-star-2 { bottom: 1px; left: 24%; }

/* The inventory: every equippable potion as a named row with its own action.
   Eleven modes plus the accents outgrew a two-row strip of unlabelled bottles,
   so this is the way to browse them; the strip stays as the quick shelf. It
   hangs above the box rather than inside it, and takes the same command-window
   frame the box has. */
.sc-picker-inv { position: absolute; inset-inline-start: 0; bottom: calc(100% + 10px);
  width: 214px; max-height: 56vh; overflow-y: auto; padding: 8px; cursor: default;
  background: hsl(var(--sc-card)); color: hsl(var(--sc-fg));
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-bottom: 5px solid hsl(var(--sc-fg) / .8);
  border-radius: var(--sc-radius);
  box-shadow:
    0 0 0 2px hsl(var(--sc-card)),
    0 0 0 4px hsl(var(--sc-fg) / .85),
    var(--sc-shadow); }
/* A tray of bottles. The row used to be a swatch, a name and an Equip button
   all saying the same thing; the bottle is the control now and the name lives
   on it, where a pointer and a screen reader both already look. */
.sc-inv-list { list-style: none; margin: 0; padding: 0;
  display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
.sc-inv-row { display: block; }
.sc-inv-potion { position: relative; display: block; width: 100%; padding: 5px 2px;
  cursor: pointer; line-height: 0; border-radius: var(--sc-radius-sm);
  border: var(--sc-border-w) solid transparent; background: none;
  color: hsl(var(--sc-fg) / .85); }
.sc-inv-potion svg { width: 24px; height: 24px; display: block; margin: 0 auto;
  pointer-events: none; }
.sc-inv-potion:hover { background: hsl(var(--sc-accent));
  border-color: hsl(var(--sc-border)); color: hsl(var(--sc-fg)); }
/* The equipped bottle keeps a filled slot AND aria-pressed, so the state is
   never carried by the fill alone. */
.sc-inv-potion[aria-pressed="true"] { background: hsl(var(--sc-primary) / .18);
  border-color: hsl(var(--sc-primary)); color: hsl(var(--sc-fg)); }
.sc-inv-potion:focus-visible { outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px; }
/* The cast. Stars around the bottle that was just taken off the tray, drawn
   lit by default so the reduced-motion path — which skips the wait entirely
   and equips at once — never shows a half-finished effect. */
.sc-cast-stars { position: absolute; inset: -2px; pointer-events: none; }
.sc-cast-stars svg { position: absolute; display: block;
  width: 7px; height: 7px; color: hsl(var(--sc-primary)); }
.sc-cast-star-0 { top: 0; left: 8%; }
.sc-cast-star-1 { top: 12%; right: 6%; }
.sc-cast-star-2 { bottom: 6%; left: 4%; }
.sc-cast-star-3 { bottom: 0; right: 12%; }
/* [flare] Scrollbars are furniture, and the OS default is the most modern
   object left on the page. Square thumb, hard edge, accent fill. The Firefox
   pair cannot express the border, so it degrades to a plain accent bar. */
* { scrollbar-color: hsl(var(--sc-primary)) hsl(var(--sc-muted)); scrollbar-width: thin; }
::-webkit-scrollbar { width: 14px; height: 14px; }
::-webkit-scrollbar-track { background: hsl(var(--sc-muted)); }
::-webkit-scrollbar-thumb {
  background: hsl(var(--sc-primary));
  border: var(--sc-border-w) solid hsl(var(--sc-bg));
  border-radius: 0;
}
::-webkit-scrollbar-thumb:hover { background: hsl(var(--sc-primary) / .82); }
::-webkit-scrollbar-corner { background: hsl(var(--sc-muted)); }

/* ===== Register an existing component =====
   The one flow built almost entirely from raw MUI — a stepper, a bare form,
   plain Typography — so it arrived with none of the design layer while every
   other page inherited it.
   This route mounts its own JSS class-name generator, and it is the only one
   that does: measured on a production build, 83 of its 90 MUI classes arrive
   counter-suffixed (MuiStepLabel-label-234, MuiBox-root-27) against 0 of ~90
   on /catalog. A CSS class selector matches whole tokens, so .MuiStepLabel-label
   cannot match class="MuiStepLabel-label-234" and every exact-class rule here
   was dead. The attribute-substring form matches both spellings, so it is
   correct on the dev server and in the image alike.
   The exact-class rules were rewritten in place rather than duplicated: these
   are route-scoped, so they cover nothing else and a second spelling would be
   dead weight. The GLOBAL Mui rules further down are a different matter and
   stay as they are.
   Note [class*="MuiStepLabel-label"] also matches MuiStepLabel-labelContainer.
   That is harmless — the container is a bare wrapper span and the label
   inherits the same declarations anyway. */
.sc-route-import [class*="MuiStepper-root"] {
  background: transparent !important;
  padding: 8px 0 16px !important;
  max-inline-size: 760px;
}
.sc-route-import [class*="MuiStepLabel-label"] {
  font-family: var(--sc-font-ui) !important;
  text-transform: none;
  letter-spacing: normal;
  font-size: var(--sc-type-control-size) !important;
  line-height: var(--sc-type-control-line) !important;
  font-weight: var(--sc-font-weight-semibold) !important;
  color: hsl(var(--sc-muted-fg)) !important;
}
/* The compound .MuiStepLabel-label.Mui-active cannot survive here: the suffix
   breaks both halves of it, so the state class is matched on its own. */
.sc-route-import [class*="MuiStepLabel-active"],
.sc-route-import [class*="MuiStepLabel-completed"] {
  color: hsl(var(--sc-fg)) !important;
  font-weight: var(--sc-font-weight-semibold) !important;
}
/* The step bubbles take the accent and the hard edge the rest of the app uses,
   rather than MUI's default flat circles. */
.sc-route-import [class*="MuiStepIcon-root"] {
  color: hsl(var(--sc-muted)) !important;
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: 50%;
}
.sc-route-import [class*="MuiStepIcon-active"],
.sc-route-import [class*="MuiStepIcon-completed"] {
  color: hsl(var(--sc-primary)) !important;
  border-color: hsl(var(--sc-primary));
}
/* The number is painted on the disc, not on the page, so it follows whichever
   fill the disc is carrying. A single primary-fg for both states put a white
   numeral on the muted disc of every step that was not the current one —
   1.1:1 in slush light, and wrong in all nine modes at both ends. */
.sc-route-import [class*="MuiStepIcon-text"] {
  fill: hsl(var(--sc-muted-fg)) !important;
}
.sc-route-import [class*="MuiStepIcon-active"] [class*="MuiStepIcon-text"],
.sc-route-import [class*="MuiStepIcon-completed"] [class*="MuiStepIcon-text"] {
  fill: hsl(var(--sc-primary-fg)) !important;
}
.sc-route-import [class*="MuiStepConnector-line"] {
  border-color: hsl(var(--sc-border)) !important;
}
/* The analysis result and the form sit in bare Papers. */
.sc-route-import [class*="MuiPaper-root"] {
  background: hsl(var(--sc-card)) !important;
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius);
  box-shadow: var(--sc-shadow);
  max-inline-size: 760px;
}
.sc-route-import [class*="MuiTypography-h6"],
.sc-route-import [class*="MuiFormLabel-root"]:not(.Mui-error),
.sc-route-import [class*="MuiInputLabel-root"]:not(.Mui-error) {
  font-family: var(--sc-font-ui) !important;
  text-transform: none;
  letter-spacing: normal;
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  color: hsl(var(--sc-fg)) !important;
}
.sc-route-import [class*="MuiTypography-body1"],
.sc-route-import [class*="MuiTypography-body2"] {
  color: hsl(var(--sc-fg));
}
/* The link rule that used to sit here is gone: the global one it duplicated is
   now [class*="MuiLink-root"] / [class*="MuiTypography-colorPrimary"] and
   reaches this route on its own — along with the two TechDocs routes, which
   have no route class and could never have been covered from here.
   The rest of this block stays: the stepper rules above have no global
   counterpart at all, and the surface/label/input/list/progress rules below
   carry declarations the global sheet does not. */
/* The repository-URL field is the page's one real input; it arrives bare. It
   sits in the Paper above, which is --sc-card, so it inherits that ground
   rather than naming --sc-bg — see the note on .sc-input. Colour only: the
   radius this rule used to repeat is already set app-wide above, and the
   label/notch geometry it might otherwise have grown lives in theme.tsx. */
.sc-route-import [class*="MuiListItem-root"] {
  border-bottom: var(--sc-border-w) solid hsl(var(--sc-border) / .6);
}
.sc-route-import [class*="MuiLinearProgress-root"] {
  border: var(--sc-border-w) solid hsl(var(--sc-border));
  border-radius: var(--sc-radius);
}

/* One title face for Pluto and stable Backstage typography hooks. Pluto's
   bare headings stay scoped under .sc; Backstage headers use their theme
   slots or stable BUI/MUI class tokens. */
.sc h1, .sc h2, .sc h3, .sc h4, .sc h5, .sc h6,
.sc-h1,
.sc-card-title,
.sc-empty-title,
.sc-qs-title,
.sc-login-title,
[class*="MuiTypography-h1"],
[class*="MuiTypography-h2"],
[class*="MuiTypography-h3"],
[class*="MuiTypography-h4"],
[class*="MuiTypography-h5"],
[class*="MuiTypography-h6"] {
  font-family: var(--sc-font-title) !important;
  letter-spacing: normal;
}

/* [flare] The konami code. Flips to a fixed NES-hardware accent and sends a
   block walking along the footer. Stored nowhere and announced nowhere: it
   resets on reload, which is the point of an easter egg. */
:root.sc-konami,
:root.sc-konami.sc-dark {
  --sc-primary: 212 100% 45%;
  --sc-ring: 212 100% 45%;
  --sc-primary-fg: 0 0% 100%;
  --sc-primary-shade: 240 10% 8%;
}
:root.sc-konami::after {
  content: '';
  position: fixed; bottom: 0; left: 0; z-index: var(--sc-z-elevated);
  width: 16px; height: 16px;
  background: hsl(var(--sc-primary));
  border: var(--sc-border-w) solid hsl(var(--sc-fg) / .8);
  pointer-events: none;
}

/* Third-party motion that ignores the motion query: React Flow animates its
   edges regardless, so it is switched off here rather than left running for
   someone who asked for stillness. */
@media (prefers-reduced-motion: reduce) {
  .react-flow__edge.animated path,
  .react-flow__edge-path { animation: none !important; }
}

/* ===== Motion =====
   Everything timed lives behind prefers-reduced-motion and uses steps(), never
   ease: smooth interpolation is what makes a pixel interface look like a modern
   interface wearing a costume. Nothing conveys state through motion alone. */
@media (prefers-reduced-motion: no-preference) {
  @keyframes sc-march { to { background-position: 32px 0; } }
  @keyframes sc-gear { to { transform: rotate(360deg); } }
  @keyframes sc-flash {
    0%, 100% { box-shadow: var(--sc-shadow); }
    50% { box-shadow: 0 0 0 4px hsl(var(--sc-primary)); }
  }
  @keyframes sc-shake {
    0%, 100% { transform: translateX(0); }
    25% { transform: translateX(-2px); }
    75% { transform: translateX(2px); }
  }
  @keyframes sc-rattle {
    0%   { transform: translate(0px, 0px); }
    25%  { transform: translate(-1px, 1px); }
    50%  { transform: translate(1px, -1px); }
    75%  { transform: translate(1px, 1px); }
    100% { transform: translate(0px, 0px); }
  }
  /* A workflow is running: 4px blocks stepping right, never sliding. */
  .sc-progress.running {
    background-image: repeating-linear-gradient(90deg,
      hsl(var(--sc-primary)) 0 16px, transparent 16px 32px);
    animation: sc-march .8s steps(8) infinite;
  }
  /* Native loading bars march in the same cells as ours; the spinner turns in
     eighths, so it reads as a sprite flipping frames rather than a ring. */
  .MuiLinearProgress-bar { animation: sc-march .8s steps(8) infinite !important; }
  .MuiCircularProgress-root::after { animation: sc-gear 1s steps(8) infinite; }
  /* The gear turns in quarter steps, like a four-frame sprite sheet. */
  .sc-state-ic.spinning { animation: sc-gear 1s steps(4) infinite; }
  /* A running step swaps its number for a spinner; the label still says "In progress". */
  .sc .sc-request-checkpoint-node .sc-request-checkpoint-spinner { display: block; }
  .sc .sc-request-checkpoint-node:has(.sc-request-checkpoint-spinner) .sc-request-checkpoint-number { display: none; }
  .sc-request-checkpoint-spinner { animation: sc-gear 0.9s steps(60) infinite; }
  .sc-flash { animation: sc-flash .4s steps(2) 2; }
  .sc-shake { animation: sc-shake .2s steps(2) 2; }
  /* Bottles knock in their slots while the shelf is being carried.
     On the sprite, never the button: the button's transform is already spoken
     for by the hover lift and the selected lift, and an animation on the same
     property would clobber both — the chosen bottle would drop back into the
     shelf for as long as the drag lasted. The svg's only existing effect is a
     drop-shadow filter, so its transform is free.
     1px, because the sprites are 26px on a pixel grid and 2px reads as a bounce.
     Absent under reduced motion by construction: the box still follows the
     pointer, which is the feedback that matters, so only decoration is lost. */
  .sc-picker-float[data-dragging='true'] .sc-potion svg {
    animation: sc-rattle .16s steps(4) infinite;
    animation-delay: calc(var(--sc-i, 0) * .04s);
  }

  /* [flare] A dialog arrives the way an 8-bit scene changes: through a dither,
     not a fade. The mask cells shrink in four steps, so the surface resolves
     cell by cell. 160ms — longer and it stops reading as a scene change and
     starts reading as a wait. */
  /* The mask lives ONLY inside the keyframes, and the last frame drops it
     entirely. Leaving it on the static rule and animating mask-size down to 1px
     ends with a sub-pixel checkerboard, which is not "finished" — it is a
     dialog permanently at half opacity. mask-image animates discretely, so the
     final frame flips it off cleanly. */
  @keyframes sc-dither-in {
    0% {
      -webkit-mask-image: repeating-conic-gradient(#000 0% 25%, transparent 0% 50%);
      mask-image: repeating-conic-gradient(#000 0% 25%, transparent 0% 50%);
      -webkit-mask-size: 12px 12px; mask-size: 12px 12px;
    }
    99% {
      -webkit-mask-image: repeating-conic-gradient(#000 0% 25%, transparent 0% 50%);
      mask-image: repeating-conic-gradient(#000 0% 25%, transparent 0% 50%);
      -webkit-mask-size: 3px 3px; mask-size: 3px 3px;
    }
    100% { -webkit-mask-image: none; mask-image: none; }
  }
  [class*="bui-DialogInner"], .MuiDialog-paper {
    animation: sc-dither-in .16s steps(4) both;
  }

  /* Ambient: presence, not information. */
  @keyframes sc-bob {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-2px); }
  }
  @keyframes sc-caret { 50% { opacity: 0; } }
  .sc-empty .sc-state-ic { animation: sc-bob 1.2s steps(2) infinite; }
  /* Slower and gentler than the empty-state bob: this one is a planet
     drifting, not a sprite hopping. steps(), like everything else here. */
  .sc-pluto-glyph { animation: sc-bob 3.2s steps(4) infinite; }
  .sc-press-start { animation: sc-caret 1s steps(1) infinite; }
  .sc-qs-box::after { animation: sc-caret 1s steps(1) infinite; }

  /* They twinkle out of step with each other: same keyframes, staggered, so
     the group never blinks as one block. */
  @keyframes sc-twinkle {
    0%, 45% { opacity: 1; }
    50%, 95% { opacity: 0; }
    100% { opacity: 1; }
  }
  .sc-tour:hover .sc-tour-star, .sc-tour:focus-visible .sc-tour-star {
    animation: sc-twinkle .6s steps(1) infinite;
  }
  /* The equipped bottle's sparkles. Two frames, so they flick rather than
     fade, and staggered by class the way the tour's six are — PixelStar takes
     no style prop, and a per-star delay in CSS needs no component change.
     0%/100% is opacity 1, which is exactly the static rule outside this query:
     with motion off the stars are simply drawn, and the equipped bottle is
     still marked by aria-pressed, by its label, and by being the only one
     left on the shelf. */
  @keyframes sc-sparkle {
    0%, 100% { opacity: 1; }
    50% { opacity: .3; }
  }
  .sc-potion .sc-potion-stars svg { animation: sc-sparkle 1.2s steps(2) infinite; }
  .sc-potion-star-1 { animation-delay: -.4s; }
  .sc-potion-star-2 { animation-delay: -.8s; }
  /* The cast: 360ms, and SchemeRoot.tsx applies the pick when it ends — the
     two durations are one number and must move together. Stepped like
     everything else here; the bottle lifts a little and the stars pop in
     around it. */
  @keyframes sc-cast {
    0% { transform: translateY(0) scale(1); }
    50% { transform: translateY(-3px) scale(1.12); }
    100% { transform: translateY(0) scale(1); }
  }
  @keyframes sc-cast-pop {
    0% { opacity: 0; }
    100% { opacity: 1; }
  }
  .sc-inv-casting svg { animation: sc-cast .36s steps(3) 1; }
  .sc-inv-casting .sc-cast-stars svg { animation: sc-cast-pop .36s steps(2) 1; }
  .sc-cast-star-1 { animation-delay: .06s; }
  .sc-cast-star-2 { animation-delay: .12s; }
  .sc-cast-star-3 { animation-delay: .18s; }

  .sc-tour-star-1 { animation-delay: -.1s; }
  .sc-tour-star-2 { animation-delay: -.25s; }
  .sc-tour-star-3 { animation-delay: -.35s; }
  .sc-tour-star-4 { animation-delay: -.45s; }
  .sc-tour-star-5 { animation-delay: -.55s; }

  /* [xp] The run cycle: two frames, and a walk bounded by the fill. */
  @keyframes sc-creep-run { to { left: calc(100% - 8px); } }
  @keyframes sc-creep-frame {
    0%, 49% { opacity: 1; }
    50%, 100% { opacity: 0; }
  }
  .sc-xp-creep { animation: sc-creep-run 3.2s steps(16) infinite; }
  /* LOADING... counts itself out, one dot at a time. */
  @keyframes sc-xp-dots {
    0% { clip-path: inset(0 100% 0 0); }
    33% { clip-path: inset(0 66% 0 0); }
    66% { clip-path: inset(0 33% 0 0); }
    100% { clip-path: inset(0 0 0 0); }
  }
  .sc-xp-dots { animation: sc-xp-dots 1.2s steps(1) infinite; }
  /* Offset so they do not march in lockstep. */
  .sc-xp-creep-1 { animation-delay: -1.1s; }
  .sc-xp-creep-2 { animation-delay: -2.2s; }
  .sc-creep-a { animation: sc-creep-frame .4s steps(1) infinite; }
  .sc-creep-b { display: block; position: absolute; inset: 0;
    animation: sc-creep-frame .4s steps(1) infinite reverse; }

  /* [xp] Level up: the bar flashes and the banner rises once. */
  @keyframes sc-xp-flash {
    0%, 100% { background-color: hsl(var(--sc-xp-tone)); }
    50% { background-color: hsl(0 0% 100%); }
  }
  @keyframes sc-xp-rise {
    from { transform: translateY(8px); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }
  .sc-xp-levelup .sc-xp-fill { animation: sc-xp-flash .3s steps(2) 2; }
  .sc-xp-banner { animation: sc-xp-rise .3s steps(3) both; }
  .sc-xp-gameover .sc-xp-track { animation: sc-shake .2s steps(2) 2; }
  @keyframes sc-walk { to { left: calc(100vw - 16px); } }
  :root.sc-konami::after { animation: sc-walk 6s steps(24) infinite; }
}

/* ===== The shared type roles ===== */
.sc-btn, .sc-nav-word, .sc-nav-tx,
.sc-dialog-h, .sc-login-title, .sc-label {
  font-family: var(--sc-font-ui);
  text-transform: none;
  letter-spacing: normal;
}
.sc-login-title { font-size: var(--sc-type-section-size); font-weight: var(--sc-font-weight-strong); line-height: var(--sc-type-section-line); }
.sc-dialog-h { font-size: var(--sc-type-section-size); font-weight: var(--sc-font-weight-strong); line-height: var(--sc-type-section-line); }
.sc-nav-word { font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); font-weight: var(--sc-font-weight-semibold); }
.sc-btn { letter-spacing: 0; }
.sc-nav-tx { font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); font-weight: var(--sc-font-weight-medium); }
.sc-label, .MuiTableCell-head, .sc-table th {
  font-size: var(--sc-type-control-size) !important;
  font-weight: var(--sc-font-weight-semibold) !important;
  text-transform: none;
  letter-spacing: normal;
}
.sc-btn, [class*="MuiButton-root"], [class*="bui-Button"] {
  text-transform: none !important;
}
:is(.sc-btn-primary, [class*="MuiButton-containedPrimary"], [class*="bui-Button"][data-variant="primary"]) {
  box-shadow: var(--sc-button-shadow) !important;
}
:is(.sc-btn-outline, [class*="MuiButton-outlined"], [class*="bui-Button"][data-variant="secondary"]) {
  box-shadow: var(--sc-button-secondary-shadow) !important;
}
:is(.sc-btn-ghost, [class*="bui-Button"][data-variant="tertiary"]) {
  box-shadow: none !important;
}
:is(.sc-btn, [class*="MuiButton-root"], [class*="bui-Button"]):is(:disabled, [aria-disabled="true"], .Mui-disabled) {
  box-shadow: none !important;
}
:root :is(.sc-btn, [class*="MuiButton-root"], [class*="bui-Button"]):active:not(:disabled):not([aria-disabled="true"]) {
  transform: none !important;
  box-shadow: inset 0 0 0 2em hsl(var(--sc-fg) / .1) !important;
}
:is(.sc-btn, [class*="MuiButton-root"], [class*="MuiIconButton-root"], [class*="bui-Button"], .sc-potion, .sc-inv-potion):focus-visible,
.sc-input:focus-visible, .sc-select:focus-visible {
  outline: 2px solid hsl(var(--sc-ring));
  outline-offset: 2px;
}
.sc-input, .sc-select { border-width: var(--sc-border-w); box-shadow: none;
  border-radius: var(--sc-radius-sm); }

.sc-skip-link {
  position: fixed;
  inset-block-start: 8px;
  inset-inline-start: 8px;
  z-index: var(--sc-z-accessibility);
  padding: 12px 16px;
  background: hsl(var(--sc-card));
  color: hsl(var(--sc-fg));
  border-radius: var(--sc-radius);
}
.sc-skip-link:not(:focus) { clip-path: inset(50%); }
.sc-skip-link:focus-visible { outline: 2px solid hsl(var(--sc-ring)); }

/* Template form: the back button replaces the scaffolder's own header
   (Create › Templates breadcrumbs and its tabs), lined up with the form card. */
.sc-template-return-wrap { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sc-space-4); padding: var(--sc-space-6) var(--sc-space-6) 0; }
/* The page h1 now carries the template's name; its card title would repeat it. */
#platform-page-content:has(.sc-template-title) [class*="MuiCardHeader-title"] { display: none; }
.sc-template-return-actions { display: flex; gap: var(--sc-space-3); justify-content: space-between; inline-size: 100%; flex-wrap: wrap; }
/* Template names and descriptions are catalog data in their own language. */
#platform-page-content:has(.sc-template-title) :is([class*="MuiCardHeader-subheader"] p, [class*="MuiFormHelperText-root"], form p) { unicode-bidi: plaintext; }
html[dir="rtl"] #platform-page-content:has(.sc-template-title) :is([class*="MuiCardHeader-subheader"] p, [class*="MuiFormHelperText-root"], form p, form [dir="auto"]) { text-align: right; }
.sc .sc-template-return { display: inline-flex; align-items: center; gap: 8px; min-height: var(--sc-button-height); padding-inline: var(--sc-space-2) var(--sc-space-4); font-size: var(--sc-type-control-size); font-weight: var(--sc-font-weight-semibold); text-decoration: none; }
.sc-template-return svg { flex: 0 0 auto; }
.sc-template-return:dir(rtl) svg { transform: scaleX(-1); }
.sc .sc-request-catalog > .sc-template-return { margin-block-end: 16px; }
.sc .sc-request-catalog-section-title + .sc-request-catalog-grid { margin-block-start: 14px; }
#platform-page-content:has(.sc-template-return-wrap) :is(.bui-PluginHeader, .sc-page-bar) { display: none; }

/* The page bar (PageLayout.tsx): one row holding a nested page's way back, the
   page's tabs and its actions, on the page's own ground rather than a strip of
   chrome. It replaces Backstage's PluginHeader, so it lines up with the
   content gutter below it. */
.sc-page-bar { display: flex; align-items: flex-end; gap: 16px; flex-wrap: wrap;
  padding: 16px 24px 0; border-bottom: 1px solid hsl(var(--sc-border)); }
.sc-page-bar .sc-tabs { margin-bottom: -1px; border-bottom: none; flex: 1 1 auto;
  /* One scrolling row on narrow screens rather than wrapped labels and a page
     wider than the phone. */
  min-width: 0; flex-wrap: nowrap; overflow-x: auto; }
.sc-page-bar .sc-tab { text-decoration: none; white-space: nowrap; flex: 0 0 auto; }
.sc-page-back { align-self: center; display: inline-flex; align-items: center; min-height: var(--sc-button-height); color: hsl(var(--sc-muted-fg));
  text-decoration: none; font-weight: var(--sc-font-weight-semibold); white-space: nowrap; }
.sc-page-back:hover { color: hsl(var(--sc-primary)); }
.sc-page-actions { margin-inline-start: auto; align-self: center; display: flex; gap: 8px; padding-bottom: 6px; }
.sc-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

/* Unread count on the Notifications icon. */
.sc-nav-ic { position: relative; }
.sc-nav-count { position: absolute; inset-block-start: -8px; inset-inline-end: -10px; min-width: 18px; height: 18px;
  padding: 0 4px; display: inline-flex; align-items: center; justify-content: center;
  color: white; background: hsl(var(--sc-destructive));
  border: 2px solid hsl(var(--sc-card)); border-radius: 999px;
  font-size: var(--sc-type-support-size); font-weight: var(--sc-font-weight-bold); line-height: var(--sc-type-support-line); }

/* The resize handle: a 6px hit area straddling the nav's right edge, showing a
   2px accent line on hover/focus. Wider than it looks, because a 2px target is
   a miss. */
.sc-nav-resize {
  position: absolute; inset-block-start: 0; inset-inline-end: 0; width: 6px; height: 100%;
  cursor: col-resize; background: transparent; z-index: var(--sc-z-elevated); }
.sc-nav-resize:hover, .sc-nav-resize:focus-visible {
  background: linear-gradient(90deg, transparent 2px, hsl(var(--sc-primary)) 2px 4px, transparent 4px); }
/* Keyboard focus also gets the system ring, inset so it stays on the 6px strip. */
.sc-nav-resize:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: -2px; }
.sc-nav.dragging { user-select: none; }
.sc-nav.dragging .sc-nav-resize {
  background: linear-gradient(90deg, transparent 2px, hsl(var(--sc-primary)) 2px 4px, transparent 4px); }

/* The scaffolder form is Material-UI, and palette.primary is a literal colour
   fixed when the theme is built (theme.tsx, the PRIMARY constant). It cannot
   read --sc-primary, because MUI runs darken()/fade() over palette values and
   would choke on a var(). So the rendered classes are overridden instead —
   they are Mui-prefixed and therefore survive a production build, unlike the
   makeStyles names MUI discards there.
   Both spellings are listed on purpose: v4 emits MuiStepIcon-active, v5 the
   global Mui-active, and the scaffolder pulls in both majors. NOTE: no
   backticks in this file, ever — it is one template literal and a backtick in
   a comment truncates the whole stylesheet. */
.MuiStepIcon-root.MuiStepIcon-active,
.MuiStepIcon-root.MuiStepIcon-completed,
.MuiStepIcon-root.Mui-active,
.MuiStepIcon-root.Mui-completed { color: hsl(var(--sc-primary)) !important; }
.MuiStepLabel-label.MuiStepLabel-active,
.MuiStepLabel-label.Mui-active { color: hsl(var(--sc-fg)) !important; }
[class*="MuiTypography-colorPrimary"] { color: hsl(var(--sc-primary)) !important; }
/* Focus rings and underlines. */
.MuiFormLabel-root.Mui-focused:not(.Mui-error) { color: hsl(var(--sc-primary)) !important; }
.MuiInput-underline:after,
.MuiFilledInput-underline:after { border-bottom-color: hsl(var(--sc-primary)) !important; }
.MuiOutlinedInput-root.Mui-focused:not(.Mui-error) [class*="MuiOutlinedInput-notchedOutline"],
.MuiOutlinedInput-root:not(.Mui-error) .MuiAutocomplete-inputFocused ~ [class*="MuiOutlinedInput-notchedOutline"] {
  border-color: hsl(var(--sc-primary)) !important; }
/* Selection controls. MUI v4 defaults Checkbox/Radio/Switch to the SECONDARY
   palette, not the primary one — an audit of a live template form found
   MuiCheckbox-colorSecondary — and palette.secondary is another literal fixed
   at theme construction, which is the purple that survived every primary-only
   override. Both colour variants are listed. */
.MuiCheckbox-colorPrimary.Mui-checked,
.MuiCheckbox-colorSecondary.Mui-checked,
.MuiRadio-colorPrimary.Mui-checked,
.MuiRadio-colorSecondary.Mui-checked,
.MuiSwitch-colorPrimary.Mui-checked,
.MuiSwitch-colorSecondary.Mui-checked { color: hsl(var(--sc-primary)) !important; }
.MuiSwitch-colorPrimary.Mui-checked + .MuiSwitch-track,
.MuiSwitch-colorSecondary.Mui-checked + .MuiSwitch-track {
  background-color: hsl(var(--sc-primary)) !important; }
/* Icon buttons that opted into an accent — the array field's add/remove/reorder
   controls are these. Found by scanning a live form for every element still
   painted with the theme's frozen palette; the label, svg and ripple inside
   them inherit the colour, so the button is the only thing to set. */
.MuiIconButton-colorPrimary,
.MuiIconButton-colorSecondary,
.MuiSvgIcon-colorPrimary,
.MuiSvgIcon-colorSecondary { color: hsl(var(--sc-primary)) !important; }

/* Buttons and progress. */
[class*="MuiButton-containedPrimary"] { background-color: hsl(var(--sc-primary)) !important;
  color: hsl(var(--sc-primary-fg)) !important; }
[class*="MuiButton-textPrimary"], [class*="MuiButton-outlinedPrimary"] { color: hsl(var(--sc-primary)) !important; }
.MuiChip-colorPrimary { background-color: hsl(var(--sc-primary)) !important;
  color: hsl(var(--sc-primary-fg)) !important; }

/* State sprite beside its badge. 16px is one screen pixel per sprite pixel —
   the size at which pixel art is sharpest; avoid non-integer multiples. */
.sc-state { display: inline-flex; align-items: center; gap: var(--sc-unit); }
.sc-state-ic { width: 16px; height: 16px; flex: 0 0 auto; color: currentColor; }

/* At a fractional device pixel ratio no fixed size divides evenly — 125% zoom
   over a 32px box is 2.5 device pixels per sprite pixel — and crispEdges
   resolves that by rounding neighbouring columns to different widths, which
   distorts the 2px features (eye sockets, teeth) first. Antialiasing is
   symmetric; the softness costs less than a lopsided sprite. CSS cannot ask
   "is this an integer multiple", so Chrome's fractional zoom steps are named. */
@media (resolution: 1.1dppx), (resolution: 1.25dppx), (resolution: 1.75dppx),
       (resolution: 2.25dppx), (resolution: 2.5dppx) {
  .sc-state-ic, .sc-potion svg, .sc-nav-mark svg, .sc-login-mark svg {
    shape-rendering: geometricPrecision;
  }
}

.sc-nav-mark { border-radius: var(--sc-radius); border: var(--sc-border-w) solid hsl(var(--sc-fg) / .8);
  box-shadow: var(--sc-shadow); }

/* The JSON tree is pixel throughout now; keys keep their weight so the
   structure still reads at a glance. */
.sc-json-key, .sc-json-toggle { font-family: var(--sc-font-ui); font-size: var(--sc-type-support-size); }
.sc-json-body { font-family: var(--sc-font-ui); font-size: var(--sc-type-support-size); }

/* Cleanup carries its own destructive signal across all color themes. */

.sc .sc-tab.sc-tab-cleanup { color: hsl(var(--sc-destructive)); display: inline-flex; align-items: center; gap: 6px; }
.sc .sc-tab.sc-tab-cleanup.active { border-bottom-color: hsl(var(--sc-destructive)); background: hsl(var(--sc-destructive) / .07); }
.sc .sc-cleanup-warning { margin: 14px 0 18px; padding: 16px 18px; border: 1px solid hsl(var(--sc-destructive) / .6); border-inline-start: 4px solid hsl(var(--sc-destructive)); border-radius: var(--sc-radius); background: hsl(var(--sc-destructive) / .07); color: hsl(var(--sc-fg)); }
/* Text in ink: red text on the red tint measured 3.78:1. The border, tint and
   icons stay destructive, so the warning still reads as one. */
.sc .sc-cleanup-warning-title, .sc .sc-cleanup-relations h3 { display: flex; align-items: center; gap: 8px; color: hsl(var(--sc-fg)); font-weight: var(--sc-font-weight-bold); }
.sc .sc-cleanup-warning-title svg, .sc .sc-cleanup-relations h3 svg { color: hsl(var(--sc-destructive)); }
.sc .sc-cleanup-warning p { margin: 8px 0 0; font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); max-width: 95ch; }
.sc .sc-cleanup-warning-compact { margin: 0 20px 14px; padding: 12px; }
.sc .sc-cleanup-warning-toggle { cursor: pointer; color: hsl(var(--sc-fg)); font-size: var(--sc-type-body-size); }
.sc .sc-cleanup-warning-toggle .sc-cleanup-warning-title { display: inline-flex; vertical-align: middle; }
.sc .sc-cleanup-warning-toggle:focus-visible { outline: 2px solid hsl(var(--sc-destructive)); outline-offset: 4px; border-radius: var(--sc-radius); }
.sc .sc-cleanup-warning-explanation p { font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); }
.sc .sc-cleanup-approval-notice { color: hsl(var(--sc-fg)); font-weight: var(--sc-font-weight-semibold); text-align: end; }
.sc .sc-home-cleanup { border-color: hsl(var(--sc-destructive) / .6); }
.sc .sc-home-cleanup > .sc-card-h .sc-card-title { min-width: 0; display: flex; align-items: center; gap: 8px; color: hsl(var(--sc-destructive)); }
.sc .sc-home-cleanup > .sc-card-h .sc-link { white-space: nowrap; color: hsl(var(--sc-destructive)); }
.sc .sc-cleanup-relations { margin: 0 0 20px; padding: 16px 20px; border: 1px solid hsl(var(--sc-destructive) / .35); border-radius: var(--sc-radius); background: hsl(var(--sc-destructive) / .035); }
.sc .sc-cleanup-relations h3 { margin: 0 0 10px; font-size: var(--sc-type-body-size); }
.sc .sc-cleanup-relations p { font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); margin: 8px 0; }
.sc .sc-cleanup-roots { padding-inline-start: 22px; }
.sc .sc-cleanup-roots > li { margin: 12px 0; }
.sc .sc-cleanup-roots ul { border-inline-start: 2px solid hsl(var(--sc-destructive) / .3); margin: 8px 0; padding-inline-start: 22px; }
.sc .sc-cleanup-roots li { overflow-wrap: anywhere; }
.sc .sc-cleanup-related-label { color: hsl(var(--sc-muted-fg)); }

.sc .sc-cleanup-request-grid details { max-width: 100%; overflow: auto; }
.sc-cleanup-confirm-list { list-style: none; margin: 14px 0 0; padding: 0; border-top: 1px solid hsl(var(--sc-border) / .55); }
.sc-cleanup-confirm-list li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid hsl(var(--sc-border) / .4); }
.sc-cleanup-confirm-list li > div { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.sc-cleanup-confirm-list li .sc-muted { font-size: var(--sc-type-support-size); }
.sc-cleanup-confirm-check { display: flex; align-items: flex-start; gap: 9px; margin-top: 16px; padding: 12px; border: 1px solid hsl(var(--sc-border)); border-radius: var(--sc-radius-sm); cursor: pointer; }
.sc-cleanup-confirm-check input { margin-top: 3px; accent-color: hsl(var(--sc-destructive)); }
tr[id^="cleanup-target-"] { scroll-margin-top: 24px; }

/* Category-first request browser: text and icon cards keep the action
   hierarchy clear without the scaffolder's decorative template artwork. */
.sc .sc-request-catalog { width: 100%; max-width: 1280px; margin-inline: auto; }
.sc .sc-request-catalog .sc-header { margin-bottom: 22px; }
.sc .sc-request-catalog-section-title { margin: 0; color: hsl(var(--sc-fg)); font-family: var(--sc-font-title); font-size: var(--sc-type-section-size); line-height: var(--sc-type-section-line); font-weight: var(--sc-font-weight-strong); letter-spacing: normal; }
.sc .sc-request-catalog-step-heading { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.sc .sc-request-catalog-eyebrow { margin: 0 0 5px; color: hsl(var(--sc-primary)); font-size: var(--sc-type-control-size); font-weight: var(--sc-font-weight-strong); letter-spacing: normal; text-transform: none; }
.sc .sc-request-catalog-help { margin: 7px 0 0; color: hsl(var(--sc-muted-fg)); }
.sc .sc-request-catalog-step { flex: 0 0 auto; padding: 6px 10px; border: 1px solid hsl(var(--sc-border)); border-radius: 999px; color: hsl(var(--sc-muted-fg)); font-size: var(--sc-type-support-size); font-weight: var(--sc-font-weight-semibold); }
.sc .sc-request-catalog-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 16px; }
.sc .sc-request-catalog-card { display: flex; min-width: 0; min-height: 104px; align-items: center; gap: 16px; padding: 16px; border: 1px solid hsl(var(--sc-border)); border-radius: var(--sc-radius); background: hsl(var(--sc-card)); color: hsl(var(--sc-card-fg)); text-decoration: none; box-shadow: 0 1px 2px hsl(var(--sc-fg) / .04); transition: transform .16s ease, border-color .16s ease, box-shadow .16s ease; }
.sc .sc-request-catalog-card:hover { transform: translateY(-2px); border-color: hsl(var(--sc-primary) / .55); box-shadow: 0 8px 24px hsl(var(--sc-fg) / .09); }
.sc .sc-request-catalog-card:focus-visible, .sc .sc-request-catalog-template:focus-visible { outline: 3px solid hsl(var(--sc-ring)); outline-offset: 3px; }
.sc .sc-request-catalog-icon { display: grid; width: 44px; height: 44px; flex: 0 0 44px; place-items: center; border-radius: 12px; background: hsl(var(--sc-primary) / .1); color: hsl(var(--sc-primary)); }
.sc .sc-request-catalog-icon :is(svg, path) { color: inherit; }
.sc .sc-request-catalog-icon svg { width: 23px; height: 23px; }
.sc .sc-request-catalog-card-copy { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 5px; }
.sc .sc-request-catalog-card-title { font-size: var(--sc-type-component-size); font-weight: var(--sc-font-weight-strong); line-height: var(--sc-type-component-line); overflow-wrap: anywhere; }
.sc .sc-request-catalog-card-description { color: hsl(var(--sc-muted-fg)); font-size: var(--sc-type-support-size); line-height: var(--sc-type-support-line); }
.sc .sc-request-catalog-count { flex: 0 0 auto; color: hsl(var(--sc-muted-fg)); font-size: var(--sc-type-support-size); white-space: nowrap; }
.sc .sc-request-catalog-chevron { width: 18px; height: 18px; flex: 0 0 18px; color: hsl(var(--sc-muted-fg)); }
.sc .sc-request-catalog-card.is-create .sc-request-catalog-icon { background: hsl(var(--sc-success) / .12); color: hsl(var(--sc-success)); }
.sc .sc-request-catalog-card.is-delete .sc-request-catalog-icon { background: hsl(var(--sc-destructive) / .1); color: hsl(var(--sc-destructive)); }
.sc .sc-request-catalog-card.is-other { border-style: dashed; }
.sc .sc-request-catalog-card.is-other .sc-request-catalog-icon { background: hsl(var(--sc-muted)); color: hsl(var(--sc-muted-fg)); }
.sc .sc-request-catalog-resource {
  display: flex; flex-direction: column; justify-content: space-between; gap: 16px;
  min-width: 0; padding: 16px 20px;
  border: var(--sc-border-w) solid hsl(var(--sc-border)); border-radius: var(--sc-radius);
  background: hsl(var(--sc-card)); color: hsl(var(--sc-card-fg));
  box-shadow: 0 1px 2px hsl(var(--sc-fg) / .04);
}
.sc .sc-request-catalog-resource.is-other { border-style: dashed; }
.sc .sc-request-catalog-resource.is-other .sc-request-catalog-icon { background: hsl(var(--sc-muted)); color: hsl(var(--sc-muted-fg)); }
.sc .sc-request-catalog-resource-head { display: flex; align-items: flex-start; gap: 14px; min-width: 0; }
.sc .sc-request-catalog-resource-head h3 { margin: 0; }
.sc .sc-request-catalog-resource-desc {
  margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.sc .sc-request-catalog-resource-actions {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  padding-block-start: 12px; border-block-start: 1px solid hsl(var(--sc-border) / .5);
}
.sc a.sc-request-catalog-action-btn {
  flex: 0 1 auto; min-height: var(--sc-button-height); padding: 4px 16px;
  text-decoration: none !important;
}
.sc a.sc-request-catalog-action-btn.sc-btn-outline {
  color: hsl(var(--sc-fg)) !important;
}
.sc a.sc-request-catalog-action-btn.sc-btn-danger:hover,
.sc a.sc-request-catalog-action-btn.sc-btn-danger:focus-visible {
  background: hsl(var(--sc-destructive) / .12) !important;
  border-color: hsl(var(--sc-destructive)) !important;
  color: hsl(var(--sc-on-destructive)) !important;
}
.sc a.sc-request-catalog-action-btn :is(span, svg, path) { color: inherit !important; }
.sc .sc-request-catalog-action-count { font-variant-numeric: tabular-nums; opacity: .85; }
.sc .sc-request-catalog-unclassified { margin: 0 0 14px; padding: 12px 14px; border: 1px solid hsl(var(--sc-warning) / .4); border-inline-start: 4px solid hsl(var(--sc-warning)); border-radius: var(--sc-radius-sm); background: hsl(var(--sc-warning) / .07); color: hsl(var(--sc-fg)); font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line); }
.sc .sc-request-catalog-template-list { display: grid; gap: 10px; margin-top: 14px; }
.sc .sc-request-catalog-template { display: flex; min-height: 68px; align-items: center; gap: 14px; padding: 14px 16px; border: 1px solid hsl(var(--sc-border)); border-radius: var(--sc-radius); background: hsl(var(--sc-card)); color: hsl(var(--sc-card-fg)); text-decoration: none; }
.sc .sc-request-catalog-template:hover { border-color: hsl(var(--sc-primary) / .55); background: hsl(var(--sc-accent) / .55); }
.sc .sc-request-catalog-template-copy { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 4px; }
.sc .sc-request-catalog-template-copy strong { overflow-wrap: anywhere; }
.sc .sc-request-catalog-template-copy > span { color: hsl(var(--sc-muted-fg)); font-size: var(--sc-type-support-size); line-height: var(--sc-type-support-line); }
.sc .sc-request-catalog-template > svg { width: 18px; flex: 0 0 18px; color: hsl(var(--sc-muted-fg)); }
.sc .sc-request-catalog-tag { flex: 0 0 auto; padding: 4px 8px; border-radius: 999px; background: hsl(var(--sc-muted)); color: hsl(var(--sc-muted-fg)); font-size: var(--sc-type-support-size); font-weight: var(--sc-font-weight-bold); }
.sc .sc-request-catalog-tag.create { background: hsl(var(--sc-success) / .12); color: hsl(var(--sc-success)); }
.sc .sc-request-catalog-tag.delete { background: hsl(var(--sc-destructive) / .1); color: hsl(var(--sc-destructive)); }
.sc .sc-request-catalog-state { padding: 24px; border: 1px dashed hsl(var(--sc-border)); border-radius: var(--sc-radius); color: hsl(var(--sc-muted-fg)); text-align: center; }
.sc-language-options { display: flex; flex-wrap: wrap; gap: 10px; }
.sc-language-note { margin: 12px 0 0; }
.sc-page[dir="rtl"] .sc-header,
.sc-page[dir="rtl"] .sc-card-h,
.sc-page[dir="rtl"] .sc-request-catalog-step-heading { text-align: start; }
.sc-page[dir="rtl"] .sc-table { direction: rtl; }
/* ...unless a block opted back into left to right (the quota change table). */
.sc-page[dir="rtl"] [dir="ltr"] .sc-table { direction: ltr; }
.sc-page[dir="rtl"] :is(input, textarea, select)[dir="auto"] { text-align: start; }
@media (max-width: 640px) {
  .sc-template-return-wrap { padding: 16px 16px 0; }
  .sc .sc-request-catalog .sc-header { margin-bottom: 18px; }
  .sc .sc-request-catalog-step-heading { align-items: flex-start; }
  .sc .sc-request-catalog-card { min-height: 88px; padding: 16px; gap: 8px; }
  .sc .sc-request-catalog-count { display: none; }
  .sc .sc-request-catalog-template { align-items: flex-start; flex-wrap: wrap; padding: 13px; }
  .sc .sc-request-catalog-template-copy { flex-basis: calc(100% - 30px); }
}


/* Admin hub: a settings index. A card per area, its links as full-width rows
   with a rule between them, the way settings indexes read. */
.sc-settings-grid { display: grid; gap: 20px; align-items: start;
  grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); grid-auto-rows: auto auto; }
/* Each card spans two rows of the grid (header, links) through subgrid, so the
   headers in a row share one height and every card's first link lines up,
   however long a description runs. A subgrid always fills both rows, so the
   card's surface is drawn on its two parts instead: the links part ends at its
   last entry rather than at the tallest card's. */
.sc-settings-card { display: grid; grid-row: span 2; grid-template-rows: subgrid;
  row-gap: 0; align-self: stretch; background: none; border: 0; border-radius: 0;
  overflow: visible; }
.sc-settings-card > .sc-card-h, .sc-settings-card > .sc-settings-links {
  background: hsl(var(--sc-card));
  border: var(--sc-border-w) solid hsl(var(--sc-border)); }
.sc-settings-card > .sc-card-h { border-bottom: 0;
  border-radius: var(--sc-radius) var(--sc-radius) 0 0; }
.sc-settings-card > .sc-settings-links { align-self: start; border-top: 0;
  overflow: hidden; border-radius: 0 0 var(--sc-radius) var(--sc-radius); }
.sc-settings-card .sc-card-h { padding-bottom: var(--sc-space-4);
  border-bottom: 1px solid hsl(var(--sc-border) / .35); }
.sc-settings-links { list-style: none; margin: 0; padding: 0; }
.sc-settings-links li + li { border-top: 1px solid hsl(var(--sc-border) / .35); }
.sc-settings-links a { display: block; padding: 12px 24px; font-size: var(--sc-type-body-size); line-height: var(--sc-type-body-line);
  color: hsl(var(--sc-primary)); text-decoration: none; }
.sc-settings-links a:hover { background: hsl(var(--sc-muted) / .5); text-decoration: underline; }
.sc-settings-links a:focus-visible { outline: 2px solid hsl(var(--sc-primary)); outline-offset: -2px; }

:root[dir="rtl"] .sc-user-settings .MuiListItem-root { text-align: start; }
:root[dir="rtl"] .sc-user-settings .MuiListItem-container:has(input[name="pin"]) {
  display: flex;
  align-items: center;
  padding-inline-end: 8px;
}
:root[dir="rtl"] .sc-user-settings .MuiListItem-container:has(input[name="pin"]) > .MuiListItem-secondaryAction {
  flex: 1;
  min-width: 0;
  padding-inline: 16px 8px;
}
:root[dir="rtl"] .sc-user-settings .MuiListItem-container:has(input[name="pin"]) > .MuiListItemSecondaryAction-root {
  position: static;
  transform: none;
}
:root[dir="rtl"] .sc-user-settings .MuiTypography-root a { unicode-bidi: isolate; }

/* Admin -> Coordinates: the tree on the left, what resolves at the picked
   place on the right. The tree panel stretches to the tables' height when it
   is the shorter one. Selection is a fill plus bold text and aria-current,
   never colour alone; the level is a letter badge and its name as a title. */
.sc-coord { display: flex; flex-wrap: wrap; gap: 16px; align-items: stretch; }
.sc-coord-tree { flex: 1 1 260px; max-width: 340px; min-width: 0; padding: 12px; display: flex;
  flex-direction: column; gap: 2px; }
/* Names keep one line at their full length; the list scrolls sideways. */
.sc-coord-tree-list { overflow-x: auto; display: flex; flex-direction: column; gap: 2px; }
.sc-coord-tree .sc-input { margin-bottom: 8px; }
.sc-coord-label { font-weight: var(--sc-font-weight-semibold); margin: 2px 4px 6px; }
.sc-coord-row { display: flex; align-items: center; gap: 2px; width: max-content; min-width: 100%; }
.sc-coord-caret { flex: 0 0 28px; height: 28px; display: inline-flex; align-items: center;
  justify-content: center; border: 0; border-radius: var(--sc-radius-sm); background: none;
  color: hsl(var(--sc-muted-fg)); font: inherit; font-size: var(--sc-type-control-size); cursor: pointer; }
button.sc-coord-caret:hover { background: hsl(var(--sc-muted)); color: hsl(var(--sc-fg)); }
button.sc-coord-caret:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: -2px; }
.sc-coord-node { display: flex; align-items: center; gap: 8px; flex: 1 0 auto;
  min-height: 40px; padding: 6px 10px; border: 0; border-radius: var(--sc-radius-sm);
  background: none; color: hsl(var(--sc-fg)); font: inherit; text-align: start; cursor: pointer;
  white-space: nowrap; }
.sc-coord-node:hover { background: hsl(var(--sc-muted)); }
.sc-coord-node:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: -2px; }
.sc-coord-node[aria-current="true"] { background: hsl(var(--sc-primary) / .12); font-weight: var(--sc-font-weight-semibold); }
.sc-coord-badge { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto;
  width: 20px; height: 20px; border-radius: 50%; font-size: var(--sc-type-support-size); font-weight: var(--sc-font-weight-bold); }
.sc-coord-badge[data-level="space"] { background: #ede9fe; color: #5b21b6; }
.sc-coord-badge[data-level="network"] { background: #e0f2fe; color: #075985; }
.sc-coord-badge[data-level="region"] { background: #dcfce7; color: #166534; }
.sc-coord-badge[data-level="island"] { background: #ffedd5; color: #9a3412; }
.sc-coord-badge[data-level="environment"] { background: #e0e7ff; color: #3730a3; }
.sc-dark .sc-coord-badge[data-level="space"] { background: #2e2350; color: #c4b5fd; }
.sc-dark .sc-coord-badge[data-level="network"] { background: #0f2a3d; color: #7dd3fc; }
.sc-dark .sc-coord-badge[data-level="region"] { background: #0f2e1d; color: #86efac; }
.sc-dark .sc-coord-badge[data-level="island"] { background: #3a2410; color: #fdba74; }
.sc-dark .sc-coord-badge[data-level="environment"] { background: #1e2448; color: #a5b4fc; }
.sc-coord-main { flex: 999 1 640px; min-width: 0; display: flex; flex-direction: column; gap: 16px; }
/* Stacked, each full width: side by side the naming table was too narrow
   for its host/cname columns. */
.sc-coord-panel { min-width: 0; }
.sc-coord-table th, .sc-coord-table td { white-space: nowrap; }
/* Compact on purpose: a dense reference view, smaller than the app's 17px tables. */
.sc-coord-tree, .sc-coord-tree .sc-input { font-size: var(--sc-type-control-size); }
.sc-coord-label { font-size: var(--sc-type-control-size); }
.sc-coord-table td { font-size: var(--sc-type-control-size); padding: 9px 12px; }
.sc-coord-table th { padding: 9px 12px; }
.sc-coord-table .sc-mono { font-family: var(--sc-font-mono, ui-monospace, monospace); font-size: .92em; }
/* The space's domain sits on its own line: it is one value, not a host and a
   cname, so it never shares the table's columns. */
.sc-coord-domain { display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 12px 14px; margin-bottom: 14px; border: 1px solid hsl(var(--sc-border));
  border-radius: var(--sc-radius-sm); background: hsl(var(--sc-muted) / .4); }
.sc-coord-domain-label { font-size: var(--sc-type-support-size); line-height: var(--sc-type-support-line); font-weight: var(--sc-font-weight-semibold); letter-spacing: normal;
  text-transform: none; color: hsl(var(--sc-muted-fg)); }
.sc-coord-domain-value { margin-inline-start: 24px; font-size: var(--sc-type-body-size); font-weight: var(--sc-font-weight-semibold); }
.sc-coord-domain-of { margin-inline-start: auto; display: inline-flex; align-items: center; gap: 8px;
  font-size: var(--sc-type-control-size); white-space: nowrap; }
.sc-coord-level { display: inline-flex; align-items: center; gap: 8px; }
.sc-coord-over { color: #8a4b0f; }
.sc-dark .sc-coord-over { color: #f2b56b; }
/* Quota page: three usage rings per location card. Track and arc are theme
   tokens, so light and dark both hold; an unsynced ring is track only. */
.sc-quota-pickers { display: flex; flex-wrap: wrap; gap: 16px; margin-bottom: 20px; }
.sc-quota-pickers .sc-field { flex: 0 1 280px; min-width: 200px; }
/* Wide enough for "✓ Saved", so the button keeps its size when it switches. */
.sc-input:disabled { opacity: .5; cursor: not-allowed; }
/* Admin › Sidebar visibility: one row per sidebar page, draggable. */
.sc-navset-k { font-size: var(--sc-type-support-size); line-height: var(--sc-type-support-line); font-weight: var(--sc-font-weight-semibold); letter-spacing: normal; text-transform: none; color: hsl(var(--sc-muted-fg)); padding: 12px 4px 6px; }
.sc-navset-list { list-style: none; margin: 0; padding: 0; border: var(--sc-border-w) solid hsl(var(--sc-border)); border-radius: var(--sc-radius); }
.sc-navset-row { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-bottom: 1px solid hsl(var(--sc-border)); background: hsl(var(--sc-card)); }
.sc-navset-row:last-child { border-bottom: 0; }
.sc-navset-row.off { opacity: .75; }
.sc-navset-row.locked .sc-seg { opacity: .5; }
.sc-navset-row.dragging { background: hsl(var(--sc-accent)); outline: 2px dashed hsl(var(--sc-primary)); outline-offset: -2px; }
.sc-navset-grip { width: 24px; height: 36px; flex: none; display: flex; align-items: center; justify-content: center; background: none; border: 0; padding: 0; color: hsl(var(--sc-muted-fg)); cursor: grab; }
.sc-navset-grip:focus-visible { outline: 2px solid hsl(var(--sc-ring)); }
.sc-navset-ic { width: 32px; height: 32px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 6px; background: hsl(var(--sc-muted)); }
.sc-navset-ic svg { width: 18px; height: 18px; }
.sc-navset-name { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.sc-navset-title { font-weight: var(--sc-font-weight-semibold); display: flex; align-items: center; gap: 10px; }
.sc-navset-path { font-size: var(--sc-type-support-size); color: hsl(var(--sc-muted-fg)); }
.sc-navset-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 28px; padding-top: 20px; border-top: 1px solid hsl(var(--sc-border)); }
.sc-seg { display: inline-flex; flex: none; border: var(--sc-border-w) solid hsl(var(--sc-border)); border-radius: var(--sc-radius-sm); overflow: hidden; }
.sc-seg button { font: inherit; font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line); font-weight: var(--sc-font-weight-semibold); min-height: var(--sc-button-compact-height); padding: 4px 12px; background: transparent; color: hsl(var(--sc-fg)); border: 0; border-inline-end: 1px solid hsl(var(--sc-border)); cursor: pointer; }
.sc-seg button:last-child { border-inline-end: 0; }
.sc-seg button:disabled { cursor: not-allowed; }
.sc-seg button.on { background: hsl(var(--sc-primary)); color: hsl(var(--sc-primary-fg)); }
.sc-seg button.on-nobody { background: hsl(var(--sc-muted)); color: hsl(var(--sc-fg)); }
.sc-seg button:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: -2px; }
/* The preview drawer, from the right. */
.sc-drawer-backdrop { position: fixed; inset: 0; z-index: var(--sc-z-backdrop); background: hsl(0 0% 0% / .5); }
.sc-drawer { position: fixed; top: 0; inset-inline-end: 0; bottom: 0; z-index: var(--sc-z-drawer); width: min(520px, 100vw); box-sizing: border-box; overflow-y: auto; padding: 20px 24px; display: flex; flex-direction: column; gap: 16px; background: hsl(var(--sc-card)); color: hsl(var(--sc-card-fg)); border-inline-start: var(--sc-border-w) solid hsl(var(--sc-border)); box-shadow: var(--sc-shadow); }
.sc-drawer-h { display: flex; justify-content: space-between; align-items: center; }
/* One grid for both columns: the titles share a row and the lists share a
   row, so a title that wraps on one side cannot push its list down. */
.sc-navset-pvs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: auto auto; grid-auto-flow: column; column-gap: 16px; row-gap: 8px; align-items: start; }
.sc-navset-pv { display: contents; }
.sc-navset-pv-title { font-size: var(--sc-type-control-size); font-weight: var(--sc-font-weight-semibold); align-self: end; }
.sc-navset-pv-list { list-style: none; margin: 0; padding: 8px; border: var(--sc-border-w) solid hsl(var(--sc-border)); border-radius: var(--sc-radius); background: hsl(var(--sc-bg)); }
/* One line per entry, so the same entry sits at the same height in both. */
.sc-navset-pv-list li { display: flex; align-items: center; gap: 10px; padding: 6px 8px; font-size: var(--sc-type-control-size); line-height: var(--sc-type-control-line); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sc-navset-pv-list li > span { flex: none; display: flex; }
.sc-navset-pv-list svg { width: 16px; height: 16px; }
@media (prefers-reduced-motion: no-preference) {
  .sc-drawer { animation: sc-drawer-in .2s steps(12) both; }
  :root[dir="rtl"] .sc-drawer { animation-name: sc-drawer-in-rtl; }
}
@keyframes sc-drawer-in { from { transform: translateX(100%); } }
@keyframes sc-drawer-in-rtl { from { transform: translateX(-100%); } }
.sc-quota-caption { margin-top: 4px; font-size: var(--sc-type-control-size); white-space: nowrap; }
.sc-quota-save { min-width: 7.5em; justify-content: center; text-align: center; }
.sc-quota-rings { display: flex; flex-wrap: wrap; justify-content: space-around; gap: 24px; }
.sc-quota-ring { margin: 0; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.sc-quota-ring-label { font-weight: var(--sc-font-weight-bold); font-size: var(--sc-type-body-size); }
.sc-quota-ring-dial { position: relative; width: 170px; height: 170px; }
.sc-quota-ring-dial svg { display: block; }
.sc-quota-ring-track { fill: none; stroke: hsl(var(--sc-border)); }
.sc-quota-ring-arc { fill: none; stroke: hsl(var(--sc-primary)); }
/* The fill animation (arc and number) lives in QuotaRing.tsx: stepped, eased
   out, and only with motion allowed. */
.sc-quota-ring-centre { position: absolute; inset: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; text-align: center; }
.sc-quota-ring-centre b { font-size: var(--sc-type-page-size); line-height: var(--sc-type-page-line); }
.sc-quota-ring-centre span { font-size: var(--sc-type-control-size); color: hsl(var(--sc-muted-fg)); }
.sc-quota-legend { margin: 0; padding: 0; list-style: none; font-size: var(--sc-type-control-size); text-align: center; }
.sc-quota-legend li { display: flex; align-items: center; gap: 6px; }
.sc-quota-key { display: inline-block; width: 10px; height: 10px; background: hsl(var(--sc-border)); }
.sc-quota-key-used { background: hsl(var(--sc-primary)); }
.sc-quota-limits { display: flex; flex-direction: column; gap: 16px; }
.sc-quota-limits .sc-field { margin-bottom: 0; }
.sc-quota-limit-row { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.sc-quota-limit-current { min-width: 112px; flex: none; font-size: var(--sc-type-control-size); white-space: nowrap; }
.sc-quota-limit-row .sc-input { width: 124px; }
.sc-field-error { color: hsl(var(--sc-on-destructive)); font-size: var(--sc-type-support-size); line-height: var(--sc-type-support-line); font-weight: var(--sc-font-weight-medium); margin: 4px 0 0; }
.sc-input[aria-invalid="true"], .sc-select[aria-invalid="true"] { border-color: hsl(var(--sc-destructive)); }
.sc-quota-change { margin-top: 16px; }
.sc-quota-change-head { display: flex; flex-direction: column; gap: 2px; margin-bottom: 8px; }
.sc-quota-change .sc-table tbody tr.sc-quota-change-row td { background: hsl(var(--sc-success) / .08); }
.sc-quota-delta { color: hsl(var(--sc-success)); font-weight: var(--sc-font-weight-bold); }
.sc-quota-delta-down { color: hsl(var(--sc-destructive)); font-weight: var(--sc-font-weight-bold); }

#platform-page-content { container: pluto-content / inline-size; }
#platform-page-content .sc-page { padding: 32px var(--sc-page-inset, 32px); }
#platform-page-content .bui-PluginHeaderToolbarIcon { display: none; }
/* Apply the page title role to the actual text. PluginHeader renders a
   Text or Link with its own body typography inside the heading. The Home
   greeting likewise has an isolated user name inside its heading. */
#platform-page-content :is(.sc-h1, .bui-HeaderTitle, .bui-PluginHeaderToolbarName),
#platform-page-content :is(.sc-h1 > bdi, .bui-PluginHeaderToolbarName > :is(.bui-Text, .bui-Link)) {
  font-family: var(--sc-font-title) !important;
  font-size: var(--sc-type-page-size) !important;
  line-height: var(--sc-type-page-line) !important;
  font-weight: var(--sc-font-weight-bold) !important;
  letter-spacing: normal !important;
  text-transform: none !important;
  color: hsl(var(--sc-fg)) !important;
}
.sc-nav-toggle-icon { display: inline-block; }
:root[dir="rtl"] :is(
  .sc-nav-toggle-icon,
  .sc-nav-sign-out svg,
  .sc-request-catalog-chevron,
  .sc-request-catalog-template > svg,
  .sc-coord-caret[aria-expanded="false"],
  .sc-directional-arrow,
  .bui-PluginHeaderBreadcrumbs svg
) { transform: scaleX(-1); }
.sc-page :is(.sc-home-request-copy h2, .sc-request-catalog-section-title),
.sc-dialog-h {
  font-size: var(--sc-type-section-size);
  line-height: var(--sc-type-section-line);
  font-weight: var(--sc-font-weight-strong);
}
.sc-table td {
  font-size: var(--sc-type-control-size);
  line-height: var(--sc-type-control-line);
  padding: var(--sc-space-2) var(--sc-space-4);
}
.sc-table :is(td, th) { text-align: start; }
.sc-request-result-id, .sc-request-checkpoint-node { font-variant-numeric: tabular-nums; }
.sc-request-detail-grid { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); }
.sc-request-detail-grid.sc-cleanup-request-grid { grid-template-columns: minmax(0, 1fr); }
.sc-btn-destructive { color: hsl(var(--sc-on-destructive)); }
.sc-btn svg, [class*="MuiButton-startIcon"] svg, [class*="MuiButton-endIcon"] svg {
  width: var(--sc-button-icon-size); height: var(--sc-button-icon-size);
}
.sc-home-request-actions .sc-btn { min-height: var(--sc-button-height); }
.sc-home-welcome-top { flex-wrap: wrap; }
.sc-header { flex-wrap: wrap; }
.sc-toolbar { flex-wrap: wrap; }
.sc-home-grid > :only-child { grid-column: 1 / -1; }
.sc .sc-request-catalog-grid { grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 24px; }
.sc-request-catalog-grid > * { grid-column: span 4; }
.sc .sc-btn-primary :is(span, svg, path),
.sc .sc-btn-danger:is(:hover, :focus-visible) :is(span, svg, path),
.sc .sc-badge bdi { color: inherit; }
.sc-directional-arrow { display: inline-block; }
:dir(rtl) > .sc-directional-arrow { transform: scaleX(-1); }
.sc-page:lang(he) :is(.sc-h1, .sc-card-title, th, .sc-label) { letter-spacing: normal; }
.sc-term { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 4px; }
.sc-term-info { position: relative; display: inline-flex; align-items: center; }
.sc .sc-term-info button {
  display: grid; place-items: center; min-width: 24px; min-height: 24px;
  color: hsl(var(--sc-primary)); background: transparent; border: 0; border-radius: 8px;
  padding: 0; cursor: pointer;
}
.sc-term-info button:hover { background: hsl(var(--sc-accent)); }
.sc-term-info button:focus-visible { outline: 2px solid hsl(var(--sc-ring)); outline-offset: 2px; }
.sc-term-info svg { color: inherit; width: 16px; height: 16px; }
.sc .sc-term-tooltip {
  position: absolute; z-index: var(--sc-z-tooltip); inset-block-start: 100%; inset-inline-start: 0;
  inline-size: max-content; max-inline-size: min(160px, 65vw); overflow-wrap: anywhere;
  padding: 4px 8px; border-radius: 8px; border: 1px solid hsl(var(--sc-border));
  background: hsl(var(--sc-card));
  font: var(--sc-font-weight-medium) var(--sc-type-support-size)/var(--sc-type-support-line) var(--sc-font-ui);
  color: hsl(var(--sc-fg)); box-shadow: var(--sc-button-secondary-shadow);
}
.sc-picker-current { margin: 0 0 8px; padding-inline: 4px; font-size: var(--sc-type-support-size); }
.sc-route-create :is([class*="MuiCardHeader-title"], [class*="MuiCardHeader-subheader"]) {
  unicode-bidi: plaintext;
  text-align: match-parent;
}
:root[dir="rtl"]:is(.sc-route-create, .sc-route-import) [class*="MuiStepConnector-alternativeLabel"] {
  right: calc(-50% + 20px) !important;
  left: calc(50% + 20px) !important;
}
:root[dir="rtl"] [class*="MuiInputLabel-outlined"]:not(.sc-route-create *) {
  left: auto;
  right: 0;
  transform-origin: top right;
}
:root[dir="rtl"] [class*="MuiInputLabel-outlined"]:not([class*="MuiInputLabel-shrink"]):not(.sc-route-create *) {
  transform: translate(-14px, 20px) scale(1);
}
:root[dir="rtl"] [class*="MuiInputLabel-outlined"][class*="MuiInputLabel-marginDense"]:not([class*="MuiInputLabel-shrink"]):not(.sc-route-create *) {
  transform: translate(-14px, 12px) scale(1);
}
:root[dir="rtl"] [class*="MuiInputLabel-outlined"][class*="MuiInputLabel-shrink"]:not(.sc-route-create *) {
  transform: translate(-14px, -7px) scale(0.75);
}
@container pluto-content (max-width: 1023px) {
  #platform-page-content .sc-page { --sc-page-inset: 24px; }
  .sc .sc-request-catalog-grid { grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 16px; }
}
@container pluto-content (max-width: 639px) {
  .sc-request-detail-grid { grid-template-columns: minmax(0, 1fr); }
  .sc .sc-request-catalog-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container.MuiGrid-spacing-xs-2 {
    grid-template-columns: minmax(0, 1fr);
  }
  /* No room beside an item: its buttons go in a row above it. */
  .sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container:has(> .MuiGrid-item > .MuiBox-root > .MuiPaper-elevation2) {
    flex-direction: column-reverse !important;
    align-items: stretch !important;
  }
  .sc-route-create [class*="MuiStepper-root"] + div .MuiGrid-container:has(> .MuiGrid-item > .MuiBox-root > .MuiPaper-elevation2) > .MuiGrid-item:last-child:not(:first-child) {
    flex-direction: row;
    justify-content: flex-end;
  }
  #platform-page-content .sc-page {
    --sc-page-inset: 16px;
    padding-block: 16px;
  }
}
@media (max-width: 600px) {
  .sc-picker-docked { inset-inline-start: 8px; bottom: 16px; }
  :root[data-nav-collapsed='true'] .sc-picker-docked { bottom: 16px; }
  .sc-nav.collapsed .sc-nav-footer { flex-direction: row; }
}
@media (max-width: 639px) {
  :root {
    --sc-type-feature-size: 32px; --sc-type-feature-line: 40px;
    --sc-type-page-size: 24px; --sc-type-page-line: 32px;
  }
}
@media (pointer: coarse) {
  :root { --sc-button-height: 48px; --sc-button-compact-height: 48px; }
  .sc-inv-list { grid-template-columns: repeat(4, 1fr); }
  .sc-picker-inv { width: min(240px, calc(100vw - 16px)); }
  .sc .sc-term-info button, .sc-picker-toggle, .sc-inv-potion { min-width: 48px; min-height: 48px; }
}
`;
