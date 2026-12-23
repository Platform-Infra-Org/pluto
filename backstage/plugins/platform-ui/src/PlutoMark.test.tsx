import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import { PLUTO_ICON_SRC, PlutoMark } from './PlutoMark';

describe('PlutoMark', () => {
  it('embeds the sculpted artwork and uses the shared theme class', () => {
    const { container } = render(<PlutoMark />);
    const img = container.querySelector('img.sc-pluto-disc.sc-pluto-icon');
    expect(img).toHaveAttribute('src', PLUTO_ICON_SRC);
    expect(PLUTO_ICON_SRC).toMatch(/^data:image\/png;base64,/);
  });

  it('carries no colour of its own', () => {
    // The active palette comes from the shared brand tile CSS.
    const { container } = render(<PlutoMark />);
    expect(container.innerHTML).not.toMatch(
      /#[0-9a-f]{3,6}\b|hsl\(\s*\d|rgba?\(\s*\d|style=/i,
    );
  });

  it('is announced where it illustrates, and silent where it decorates', () => {
    // On the maintenance page it is the illustration for the message beside
    // it; in the home page's spare cell it says nothing a screen reader
    // needs, and an "image: Pluto" announcement there is pure noise.
    const named = render(<PlutoMark />).container.querySelector('img');
    expect(named).toHaveAttribute('alt', 'Pluto');
    expect(named).not.toHaveAttribute('aria-hidden');

    const deco = render(<PlutoMark decorative />).container.querySelector(
      'img',
    );
    expect(deco).toHaveAttribute('alt', '');
    expect(deco).toHaveAttribute('aria-hidden', 'true');
  });
});
