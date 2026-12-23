import { platformLight } from './theme';
import { Z_INDEX } from './zIndex';

it.each(['v4', 'v5'] as const)('applies the shared layer scale to MUI %s', version => {
  expect(platformLight.getTheme(version)?.zIndex).toMatchObject({
    drawer: Z_INDEX.sidebar,
    fab: Z_INDEX.fab,
    modal: Z_INDEX.modal,
    tooltip: Z_INDEX.tooltip,
  });
});

/**
 * The scaffolder form's fields are MUI v4 components, and their label geometry
 * is set through the theme's published override keys. Nothing rendered this
 * file before: a selector that never matches produces no error, no failing
 * test, and a label sitting outside the notch cut for it.
 */
describe('input label geometry', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const overrides = (platformLight.getTheme('v4') as any).overrides;
  const label = overrides.MuiInputLabel;
  const outline = overrides.MuiOutlinedInput;

  it('pins the create-route label above the box, in the flow', () => {
    // MUI floats this label: empty, it sat inside the box as a 19px
    // placeholder; filled, it jumped onto (or, outlined, into) the top border.
    // Pinned, it sits over the box like .sc-label over our own fields, in both
    // states, and never moves. `position: relative` puts it in the flow, so a
    // title that wraps pushes the box down instead of overlapping it.
    const keys = Object.keys(label.formControl);
    expect(keys).toHaveLength(1);
    const selector = keys[0];
    expect(selector).toContain('.sc-route-create');
    expect(label.formControl[selector]).toEqual({
      position: 'relative',
      left: 0,
      transform: 'none',
      transition: 'none',
      marginBottom: '8px',
    });
  });

  it('scopes bold InfoCard header typography to titles so subheaders stay regular', () => {
    const header = overrides.BackstageInfoCard.header;
    expect(header['& *']).toBeUndefined();
    expect(header['& [class*="MuiCardHeader-title"]'].fontWeight).toContain(
      '--sc-font-weight-strong',
    );
    expect(
      header[
        '& [class*="MuiCardHeader-subheader"], & [class*="MuiCardHeader-subheader"] p'
      ].fontWeight,
    ).toContain('--sc-font-weight-regular');
  });

  it('covers standard and outlined labels, not filled', () => {
    // The pickers (EntityPicker, OwnerPicker, …) are outlined and pin the
    // same way. Substring matching because MUI v4 suffixes its class names.
    const selector = Object.keys(label.formControl)[0];
    expect(selector).not.toContain('MuiInputLabel-outlined');
    expect(selector).toContain(':not([class*="MuiInputLabel-filled"])');
  });

  it('drops the space MUI reserves for a floating standard label', () => {
    // The in-flow label brings its own height and gap.
    expect(overrides.MuiInput.formControl).toEqual({
      '.sc-route-create label + &': { marginTop: 0 },
    });
  });

  it('cuts no notch for a label that is no longer in the border', () => {
    expect(outline.notchedOutline['.sc-route-create & legend']).toEqual({
      display: 'none',
    });
  });

  it('keeps the outlined reset and its 2px-border clearance', () => {
    expect(label.outlined.left).toBe('0');
    // MUI's -6px assumes a 1px border; ours is 2px.
    expect(label.outlined['&.MuiInputLabel-shrink'].transform).toBe(
      'translate(14px, -7px) scale(0.75)',
    );
    // The shrink slot's 4px would widen the label past the notch.
    expect(label.outlined['&.MuiInputLabel-shrink'].paddingInlineEnd).toBe('0');
  });

  it('measures the notch with the same metrics the label paints', () => {
    // MUI sizes the notch from the legend's own rendered text (width:auto,
    // fontSize .75em). Every property styles.ts forces on the label must be
    // mirrored here or the notch is cut for a different string, and the error
    // grows with the title's length.
    expect(outline.notchedOutline['& legend']).toEqual({
      textTransform: 'none',
      fontFamily: 'var(--sc-font-ui)',
      letterSpacing: 'normal',
      fontWeight: 'var(--sc-font-weight-semibold)',
    });
  });
});
