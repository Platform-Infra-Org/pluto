# Sculpted Pluto brand mark

## Decision

Use the supplied sculpted Pluto artwork as the default app mark. The shared logo keeps the image's light and shadow and takes its hue from the active primary palette through luminosity blending. The accent is read from the same semantic token used by the existing brand tiles. The browser tab icon uses the same blend, and the static startup and installed-app icons use the supplied artwork in its original colors.

## Atomic design and routes

- Atom: `PlutoIcon` and `PlutoMark` share one local artwork source. The artwork uses the existing primary color, radius and tile geometry.
- Molecules and organisms: the shared `PlatformMark` supplies the sidebar brand, sign-in card and assistant brand tiles, including assistant avatars.
- Templates and pages: Home keeps the original photographic illustration and animated bident. Maintenance uses the larger sculpted branded illustration. Settings continues to control the existing palette and appearance modes across routes.

The existing configurable brand mark and fixed favicon remain supported for deployments with their own identity. The mark is decorative when adjacent text names the app. The larger illustration retains its existing accessible name when needed.

## Verification

Before the update, the local Home route showed the photographed Pluto disc and bident in the sidebar and assistant. After the update, the same tiles showed the sculpted planet. The browser review observed the blue GitHub palette, green Nightshade palette, system dark appearance and explicit light appearance, the English left-to-right and Hebrew right-to-left sidebar layouts, and the assistant header and avatar image loads. The original palette, language and system appearance setting were restored.

TypeScript and the focused branding, theme, sign-in, navigation and assistant test selection passed (122 tests). The sign-in and maintenance visuals and a narrow viewport were not inspected in the browser. The tab icon generation is covered by regression tests; browser chrome and installed-app icons were not visually inspected.

## Deployment correction

The default mark now embeds a 384px copy of the supplied PNG in the frontend bundle. The shipped favicon files and full-resolution artwork remain available as public assets. The shared runtime mark and generated tab icon no longer depend on `/branding/sculpted-pluto.png` being served from a deployment's site root. The application's existing CSP permits the embedded PNG.

Verification: TypeScript, 122 focused tests, and the production frontend build passed. The production JavaScript contains the exact embedded PNG. The local sidebar and assistant image elements decoded the embedded 384px image successfully.

## Home illustration

Keep the existing New Horizons photograph, pixelated treatment, scanlines and animated bident in the optional `pluto` Home section. The decorative illustration uses its original geometry and theme tokens. The independent sculpted mark remains the default for every app icon and the maintenance illustration.
