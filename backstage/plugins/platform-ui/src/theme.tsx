import { ReactNode } from 'react';
import { ThemeBlueprint } from '@backstage/plugin-app-react';
import {
  AppRootElementBlueprint,
  PageBlueprint,
  createExtension,
  createExtensionInput,
  coreExtensionData,
  createFrontendModule,
} from '@backstage/frontend-plugin-api';
import {
  createUnifiedTheme,
  genPageTheme,
  palettes,
  shapes,
  UnifiedThemeProvider,
} from '@backstage/theme';
import LightIcon from '@material-ui/icons/WbSunny';
import DarkIcon from '@material-ui/icons/Brightness2';
import { SchemeRoot } from './SchemeRoot';
import { PlutoOAuthRequestDialog } from './OAuthRequestDialog';
import { navContent } from './CustomNav';
import { pageLayout } from './PageLayout';
import { AppLayoutContent } from './AppLayoutContent';
import { Z_INDEX } from './zIndex';

// MUI theme = the Backstage chrome + native pages. The injected shadcn CSS
// (styles.ts) reskins those MUI surfaces to follow the color picker; this theme
// carries a matching neutral palette + flat component defaults.
const PRIMARY = '#6366f1';
const PRIMARY_DARK = '#818cf8';
const ACCENT = '#8b5cf6';
// Give native Backstage components the same font stack as custom surfaces.
// Read through a variable so a mode potion can change the face. MUI freezes
// typography at theme construction, so a static string here would leave every
// native Backstage surfaces on a stale font while our own pages changed.
const FONT =
  "var(--sc-font-ui, 'Mona Sans VF', 'Heebo', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif)";

type Tone = {
  primary: string;
  bg: string;
  surface: string;
  border: string;
  navBg: string;
};
const LIGHT: Tone = {
  primary: PRIMARY,
  bg: '#f6f6f8',
  surface: '#ffffff',
  border: '#e6e6ec',
  navBg: '#ffffff',
};
const DARK: Tone = {
  primary: PRIMARY_DARK,
  bg: '#0f0e15',
  surface: '#17151f',
  border: '#2a2733',
  navBg: '#17151f',
};

/**
 * A page theme whose gradient follows the picker.
 *
 * genPageTheme joins its `colors` into a literal `linear-gradient(90deg, …)` at
 * theme construction, so the ownership tiles on /catalog/default/group/* and
 * /user/* wore a baked indigo→violet in all nine modes and both registers —
 * the loudest element on those pages, and not reachable as a token from CSS.
 * The returned object is plain, so the gradient half is rewritten to read a
 * variable, exactly as GRAPH_OVERRIDES and --sc-header-art do. The shape URI
 * is taken from what genPageTheme itself produced rather than transcribed.
 *
 * Exported so a test can assert on it; the built theme is not introspectable.
 */
function pageThemeOf(shape: string) {
  const base = genPageTheme({ colors: [PRIMARY, ACCENT], shape });
  return {
    ...base,
    backgroundImage: `${shape},  linear-gradient(90deg, hsl(var(--sc-primary)), hsl(var(--sc-primary) / .65))`,
  };
}

export const pageThemes = {
  home: pageThemeOf(shapes.wave),
  documentation: pageThemeOf(shapes.wave2),
  tool: pageThemeOf(shapes.round),
  service: pageThemeOf(shapes.wave),
  other: pageThemeOf(shapes.wave),
  app: pageThemeOf(shapes.wave),
  apis: pageThemeOf(shapes.wave),
};

/**
 * The app visualizer's four override keys.
 *
 * Every value reads a token rather than a literal. The hex that used to sit
 * here was picked for one dark palette, so the graph stayed that colour in
 * every mode and in light mode — a dark canvas with pale nodes on a parchment
 * page. MUI freezes these at theme construction, so a CSS variable is the only
 * way they can follow the live theme, which is the same reason the header art
 * is reached through one.
 *
 * Exported so a test can assert on the object; the built theme is not
 * introspectable.
 */
export const GRAPH_OVERRIDES = {
  BackstageDependencyGraphNode: {
    styleOverrides: {
      node: { fill: 'hsl(var(--sc-card))', stroke: 'hsl(var(--sc-border))' },
    },
  },
  BackstageDependencyGraphDefaultNode: {
    styleOverrides: {
      node: {
        fill: 'hsl(var(--sc-card))',
        stroke: 'hsl(var(--sc-border))',
        rx: 8,
        ry: 8,
      },
      text: { fill: 'hsl(var(--sc-fg))' },
    },
  },
  BackstageDependencyGraphDefaultLabel: {
    styleOverrides: { text: { fill: 'hsl(var(--sc-fg))' } },
  },
  BackstageDependencyGraphEdge: {
    styleOverrides: { path: { stroke: 'hsl(var(--sc-border) / .55)' } },
  },
};

function makeTheme(mode: 'light' | 'dark', t: Tone) {
  const base = mode === 'light' ? palettes.light : palettes.dark;
  // Backstage's own components are styled here, through their published
  // override keys and slot names, rather than by matching hashed class
  // prefixes from injected CSS. The slots are typed by @backstage/core-components
  // (HeaderClassKey, InfoCardClassKey, …), so a renamed slot fails tsc instead
  // of silently rendering unstyled.
  //
  // Kept as an untyped local rather than inlined, because BackstageAutocomplete
  // below isn't a known key (it ships from @backstage/plugin-catalog-react, not
  // core-components) — inlined into the createUnifiedTheme() call it would hit
  // TS2353 (excess property) since that check only fires on fresh object
  // literals; passed in by reference it's a normal structural assignment,
  // which permits the extra key.
  const componentOverrides = {
    // The app visualizer still renders Backstage's SVG DependencyGraph — it is
    // a different feature from the catalog graph, and these four keys are what
    // keep it on the platform's palette. They were deleted with the catalog
    // graph's overrides and left the visualizer unstyled: a transparent canvas
    // with default light-blue nodes on a dark page.
    ...GRAPH_OVERRIDES,
    BackstageHeader: {
      styleOverrides: {
        header: {
          // The hook a mode potion fills; `none` keeps every other scheme
          // byte-identical. A CSS selector cannot reach this element —
          // BackstageHeader-* becomes jss<n> in a production build.
          backgroundImage: 'var(--sc-header-art, none)',
          // The band needs more than an image to be a band: a repeating
          // ornament has to be sized, tiled on one axis and pinned to an
          // edge. Four hooks rather than one, each inert by default so every
          // other scheme renders exactly as it did before.
          backgroundSize: 'var(--sc-header-art-size, auto)',
          backgroundRepeat: 'var(--sc-header-art-repeat, repeat)',
          backgroundPosition: 'var(--sc-header-art-pos, 0 0)',
          backgroundColor: 'hsl(var(--sc-card))',
          boxShadow: 'none',
          borderBottom: '1px solid hsl(var(--sc-border))',
          paddingTop: 16,
          paddingBottom: 14,
          minHeight: 0,
        },
        title: {
          color: 'hsl(var(--sc-fg))',
          fontFamily: 'var(--sc-font-title) !important',
          textTransform: 'none',
          fontWeight: 'var(--sc-font-weight-bold)',
          fontSize: 'var(--sc-type-page-size) !important',
          lineHeight: 'var(--sc-type-page-line) !important',
          // The block caret (see .sc-h1::after in styles.ts for the sibling
          // selectors this can't share, since a hashed class fragment
          // doesn't survive a production build).
          '&::after': {
            content: "'\\258C' / ''",
            marginInlineStart: 4,
            color: 'hsl(var(--sc-primary))',
          },
          '@media (prefers-reduced-motion: no-preference)': {
            '&::after': {
              animation: 'sc-caret 1s steps(1) infinite',
            },
          },
        },
        subtitle: { color: 'hsl(var(--sc-muted-fg))' },
        type: { color: 'hsl(var(--sc-muted-fg))' },
      },
    },
    BackstageHeaderLabel: {
      styleOverrides: { label: { color: 'hsl(var(--sc-muted-fg))' } },
    },
    BackstageContent: {
      styleOverrides: {
        root: { background: 'hsl(var(--sc-bg))' },
      },
    },
    BackstageContentHeader: {
      styleOverrides: {
        title: {
          fontFamily: 'var(--sc-font-ui) !important',
          textTransform: 'none !important',
          letterSpacing: 'normal !important',
          fontSize: 'var(--sc-type-page-size) !important',
          lineHeight: 'var(--sc-type-page-line) !important',
          fontWeight: 'var(--sc-font-weight-bold) !important',
        },
      },
    },
    BackstageInfoCard: {
      styleOverrides: {
        header: {
          backgroundColor: 'hsl(var(--sc-card))',
          color: 'hsl(var(--sc-fg))',
          borderBottom: '1px solid hsl(var(--sc-border))',
          '& [class*="MuiCardHeader-title"]': {
            fontSize: 'var(--sc-type-component-size) !important',
            lineHeight: 'var(--sc-type-component-line) !important',
            fontWeight: 'var(--sc-font-weight-strong) !important',
            color: 'hsl(var(--sc-fg))',
          },
          '& [class*="MuiCardHeader-subheader"], & [class*="MuiCardHeader-subheader"] p':
            {
              fontSize: 'var(--sc-type-control-size) !important',
              lineHeight: 'var(--sc-type-control-line) !important',
              fontWeight: 'var(--sc-font-weight-regular) !important',
              color: 'hsl(var(--sc-muted-fg))',
              margin: '4px 0 0',
            },
        },
      },
    },
    BackstageItemCardHeader: {
      styleOverrides: {
        // No title/subtitle slot: the title is a plain Typography child, so
        // font/text-transform on root reaches it by inheritance. The
        // pixel-art background gradient stays in styles.ts (CSS is simpler
        // than a style object for that part), keyed off a stable class.
        root: {
          fontFamily: 'var(--sc-font-ui) !important',
          textTransform: 'none !important',
          letterSpacing: 'normal !important',
          fontSize: 'var(--sc-type-component-size) !important',
          lineHeight: 'var(--sc-type-component-line) !important',
          fontWeight: 'var(--sc-font-weight-strong) !important',
        },
      },
    },
    // BackstageAutocomplete isn't part of BackstageComponentsNameToClassKey
    // (it ships from @backstage/plugin-catalog-react, not core-components) —
    // see the comment on componentOverrides above for how this avoids TS2353.
    BackstageAutocomplete: {
      styleOverrides: {
        label: {
          fontFamily: 'var(--sc-font-ui) !important',
          textTransform: 'none !important',
          letterSpacing: 'normal !important',
          fontSize: 'var(--sc-type-control-size) !important',
          lineHeight: 'var(--sc-type-control-line) !important',
          fontWeight: 'var(--sc-font-weight-semibold) !important',
        },
      },
    },
    // Input geometry lives here, not in styles.ts: MUI publishes these slots,
    // and createUnifiedTheme runs transformV5ComponentThemesToV4 over every
    // Mui* key, so a v5-shaped override reaches the MUI v4 scaffolder form.
    // The outlined/notchedOutline corrections below are app-wide on purpose
    // (slot-scoped, not route-scoped) — that is what makes them cover
    // EntityPicker/OwnedEntityPicker/RepoUrlPicker wherever a template uses
    // one, not just on the create route.
    MuiInputLabel: {
      styleOverrides: {
        // `formControl` is NOT the standard variant only: MUI v4 puts that
        // class on every label inside a FormControl, so an outlined label
        // carries both formControl and outlined. What separates them is
        // cascade order — MUI declares `outlined` after `formControl` in its
        // own styles object, that key order survives the theme merge, and at
        // equal specificity the later rule wins. Hence the explicit reset in
        // the outlined slot below.
        //
        // The `var(--sc-field-x)` inset itself is nested under
        // `.sc-route-create &`, not applied bare: it exists only to align
        // with the boxed standard-variant field
        // (`.sc-route-create [class*="MuiInput-root"]` in styles.ts, padding
        // `3px var(--sc-field-x)`) that exists on the scaffolder create route
        // and nowhere else. Applied bare it shifted every standard MUI label
        // in the app — catalog filters, the import page, table pagination —
        // by 10px, none of which was ever measured against this box.
        formControl: {
          // Standard-variant labels only. The :not() pair is load-bearing:
          // this selector is (0,2,0) and the `outlined` reset below is
          // (0,1,0), so without them the inset wins on the create route and
          // an outlined label sits 10px right of the notch that was cut for
          // it. Matched by substring because MUI v4 suffixes its class names
          // (MuiInputLabel-outlined-234), the same reason styles.ts uses
          // [class*=] throughout.
          //
          // On that route the label is pinned *above* the box, in both the
          // empty and the filled state, the way .sc-label sits over our own
          // fields (DynamicSelect, PlatformSecret, PlatformFile). MUI's
          // floating label was built for an underline, not a box: empty, it
          // sat inside the box as an oversized placeholder; filled, it jumped
          // onto the top border. Pinned, the two field kinds read as one form,
          // and a number input holding text the browser rejects (value "")
          // can no longer drop its label back over that text.
          //
          // It is taken out of absolute positioning and put in the flow, so
          // the box starts under however many lines the label wraps to — a
          // fixed gap sized for one line let a long title's second line sit
          // on the box. `transform` and `transition` beat both MUI positions
          // (this selector outranks `.MuiInputLabel-shrink` and the outlined
          // shrink below), so nothing moves, which also satisfies the
          // steps()-only motion rule. Both variants: the pickers (outlined)
          // pin the same way, and MuiOutlinedInput drops the notch cut for a
          // label that no longer sits in the border. Its type is set in
          // styles.ts, where the global `!important` label rule can be
          // answered.
          '.sc-route-create &:not([class*="MuiInputLabel-filled"])': {
            position: 'relative',
            left: 0,
            transform: 'none',
            transition: 'none',
            marginBottom: '8px',
          },
        },
        shrink: {
          paddingInlineEnd: '4px',
        },
        outlined: {
          // left: 0 is load-bearing, not redundant. It cancels the
          // .sc-route-create standard-variant inset that formControl above
          // also applies to this label there; delete it and the label
          // desyncs from its <legend> notch again on that route, which is
          // the exact bug this block exists to fix. The shrunk state then
          // gets one more pixel of clearance than MUI's -6px, which assumes
          // a 1px border where ours is 2px. This correction stays app-wide
          // — it is corrective (undoing the create-route inset), not
          // decorative, so every outlined label needs it, not just create's.
          left: '0',
          '&.MuiInputLabel-shrink': {
            paddingInlineEnd: '0',
            transform: 'translate(14px, -7px) scale(0.75)',
          },
        },
      },
    },
    MuiInput: {
      styleOverrides: {
        // MUI reserves 16px above a standard input for a label that shrinks
        // onto its underline. The create-route label is in the flow now
        // (MuiInputLabel formControl) and brings its own height and 6px gap,
        // so the reservation would only add space.
        formControl: {
          '.sc-route-create label + &': { marginTop: 0 },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        notchedOutline: {
          // The <legend> MUI generates from the raw title must keep the same
          // type metrics as the visible label, or the notch can be cut too narrow for the
          // text sitting in it.
          // MUI already sizes the notch to the label: legendLabelled is
          // width:auto at fontSize .75em, matching the label's scale(.75)
          // (NotchedOutline.js). It only fits if the legend renders the same
          // string with the same metrics — so every property styles.ts forces
          // on the label has to be mirrored here, or the two measure
          // differently and the error grows with the title's length.
          '& legend': {
            textTransform: 'none',
            fontFamily: 'var(--sc-font-ui)',
            letterSpacing: 'normal',
            fontWeight: 'var(--sc-font-weight-semibold)',
          },
          // On the create route the label is pinned above the box
          // (MuiInputLabel formControl), so there is nothing to cut a notch
          // for: without this the border opens a label-wide gap on focus.
          '.sc-route-create & legend': { display: 'none' },
        },
      },
    },
    BackstageSidebarPage: {
      styleOverrides: {
        root: {
          // !important is load-bearing here: SidebarPage sets its own
          // padding-left (224px, its default sidebar width) inside a
          // breakpoint, which otherwise wins and misaligns the content
          // against our 240px nav.
          paddingInlineStart: 'var(--sc-nav-w) !important',
          // An open side panel (the assistant) takes its width from the page.
          paddingInlineEnd: 'var(--sc-side-panel-w, 0px) !important',
          transition: 'none',
          '@media (max-width: 600px)': {
            paddingInlineStart: '0 !important',
          },
        },
      },
    },
  };
  const theme = createUnifiedTheme({
    fontFamily: FONT,
    palette: {
      ...base,
      primary: { main: t.primary },
      secondary: { main: ACCENT },
      background: { default: t.bg, paper: t.surface },
      navigation: {
        ...base.navigation,
        background: t.navBg,
        indicator: t.primary,
        color: mode === 'light' ? '#4b5563' : '#c9c5d8',
        selectedColor: t.primary,
        navItem: { hoverBackground: mode === 'light' ? '#f1f1f4' : '#201d29' },
      },
    },
    pageTheme: pageThemes,
    components: componentOverrides,
    typography: {
      fontFamily: FONT,
      fontSize: 16,
      h1: {
        fontSize: 'var(--sc-type-page-size, 32px)',
        lineHeight: 'var(--sc-type-page-line, 40px)',
        fontWeight: 'var(--sc-font-weight-bold)',
        letterSpacing: 'normal',
      },
      h2: {
        fontSize: 'var(--sc-type-section-size, 24px)',
        lineHeight: 'var(--sc-type-section-line, 32px)',
        fontWeight: 'var(--sc-font-weight-strong)',
        letterSpacing: 'normal',
      },
      h3: {
        fontSize: 'var(--sc-type-component-size, 16px)',
        lineHeight: 'var(--sc-type-component-line, 24px)',
        fontWeight: 'var(--sc-font-weight-strong)',
      },
      h4: {
        fontSize: 'var(--sc-type-control-size, 14px)',
        lineHeight: 'var(--sc-type-control-line, 24px)',
        fontWeight: 'var(--sc-font-weight-semibold)',
      },
      body1: {
        fontSize: 'var(--sc-type-body-size, 16px)',
        lineHeight: 'var(--sc-type-body-line, 24px)',
        fontWeight: 'var(--sc-font-weight-regular)',
      },
      body2: {
        fontSize: 'var(--sc-type-control-size, 14px)',
        lineHeight: 'var(--sc-type-control-line, 24px)',
        fontWeight: 'var(--sc-font-weight-regular)',
      },
      caption: {
        fontSize: 'var(--sc-type-support-size, 12px)',
        lineHeight: 'var(--sc-type-support-line, 16px)',
        fontWeight: 'var(--sc-font-weight-medium)',
      },
      button: {
        fontSize: 'var(--sc-type-control-size, 14px)',
        lineHeight: 'var(--sc-type-control-line, 24px)',
        fontWeight: 'var(--sc-font-weight-semibold)',
        textTransform: 'none',
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
  });
  // UnifiedThemeOptions does not expose MUI's zIndex option.
  const layers = {
    mobileStepper: Z_INDEX.stepper,
    fab: Z_INDEX.fab,
    speedDial: Z_INDEX.fab,
    appBar: Z_INDEX.header,
    drawer: Z_INDEX.sidebar,
    modal: Z_INDEX.modal,
    snackbar: Z_INDEX.toast,
    tooltip: Z_INDEX.tooltip,
  };
  for (const version of ['v4', 'v5'] as const) {
    const muiTheme = theme.getTheme(version);
    if (muiTheme) Object.assign(muiTheme.zIndex, layers);
  }
  return theme;
}

/**
 * Exported for theme.test.ts only. Input geometry lives in these override keys
 * rather than in styles.ts (design-system.md), and a selector here that never
 * matches fails silently — no test rendered this file before, which is how a
 * label sat 10px outside its own notch on a shipped build.
 */
export const platformLight = makeTheme('light', LIGHT);
const platformDark = makeTheme('dark', DARK);

function themeExt(
  id: string,
  title: string,
  variant: 'light' | 'dark',
  theme: unknown,
) {
  return ThemeBlueprint.make({
    name: id,
    params: {
      theme: {
        id,
        title,
        variant,
        icon: variant === 'light' ? <LightIcon /> : <DarkIcon />,
        Provider: ({ children }: { children: ReactNode }) => (
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          <UnifiedThemeProvider theme={theme as any}>
            {children}
          </UnifiedThemeProvider>
        ),
      },
    },
  });
}

const lightTheme = themeExt(
  'platform-light',
  'Platform Light',
  'light',
  platformLight,
);
const darkTheme = themeExt(
  'platform-dark',
  'Platform Dark',
  'dark',
  platformDark,
);

const schemeRoot = AppRootElementBlueprint.make({
  name: 'scheme-root',
  params: { element: <SchemeRoot /> },
});

// Replaces Backstage's built-in `app-root-element:app/oauth-request-dialog`
// with Pluto's Dialog-based prompt so re-authentication matches the design
// system, RTL layout, and user-chosen color scheme/light-dark register.
const oauthRequestDialog = AppRootElementBlueprint.make({
  name: 'oauth-request-dialog',
  params: { element: <PlutoOAuthRequestDialog /> },
});

// Replaces the request form's content with the maintenance page for
// non-admins while maintenance mode is on (see MaintenanceGate.tsx).
//
// This overrides the built-in `app/layout` extension (disabled in
// app-config.yaml under `app.extensions`) instead of wrapping `app/root`'s
// `children` with AppRootWrapperBlueprint: that wrapper sits around
// app/layout's own output, where nav and content are already composed into
// one element, so swapping `children` for the maintenance page there deletes
// the sidebar and header too. Reimplementing app/layout's own factory
// (SidebarPage(nav, content) — see AppLayout.esm.js in @backstage/plugin-app)
// and gating only `content` keeps the shell intact. The composition itself
// lives in AppLayoutContent.tsx, so it can be unit tested directly.
const appLayout = createExtension({
  name: 'layout',
  attachTo: { id: 'app/root', input: 'children' },
  inputs: {
    nav: createExtensionInput([coreExtensionData.reactElement], {
      singleton: true,
    }),
    content: createExtensionInput([coreExtensionData.reactElement], {
      singleton: true,
    }),
  },
  output: [coreExtensionData.reactElement],
  factory: ({ inputs }) => [
    coreExtensionData.reactElement(
      <AppLayoutContent
        nav={inputs.nav.get(coreExtensionData.reactElement)}
        content={inputs.content.get(coreExtensionData.reactElement)}
      />,
    ),
  ],
});

/**
 * The single platform-ui plugin feature: the shadcn theme (light/dark), the
 * global shadcn CSS + color picker (SchemeRoot), and the custom shadcn nav.
 * Add this one entry to the app's `features`.
 */
/**
 * Our catalog graph, replacing the built-in one at the same path.
 *
 * The path must stay /catalog-graph: the relations card links there, and
 * CustomNav hides that exact href from the sidebar — registering anything else
 * would silently un-hide it.
 */
const catalogGraphPage = PageBlueprint.make({
  name: 'catalog-graph',
  params: {
    path: '/catalog-graph',
    // The page renders its own visible h1; the layout's hidden one would be a second.
    noHeader: true,
    loader: () =>
      import('./CatalogGraphPage').then(m => <m.CatalogGraphPage />),
  },
});

export const platformUiModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    lightTheme,
    darkTheme,
    schemeRoot,
    oauthRequestDialog,
    appLayout,
    navContent,
    pageLayout,
    catalogGraphPage,
  ],
});
