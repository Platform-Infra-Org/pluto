import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { ApiProvider } from '@backstage/core-app-api';
import { TestApiRegistry } from '@backstage/test-utils';
import { configApiRef } from '@backstage/core-plugin-api';
import { ConfigReader } from '@backstage/config';
import { appLanguageApiRef } from '@backstage/frontend-plugin-api';
import {
  Button,
  CardHeader,
  Dialog,
  Field,
  Input,
  Page,
  PixelSprite,
  PlatformMark,
  Textarea,
} from './components';
import { spriteRects, TEMPLE } from './sprites';

const renderMark = (config: object) =>
  render(
    <ApiProvider
      apis={TestApiRegistry.from([configApiRef, new ConfigReader(config)])}
    >
      <PlatformMark />
    </ApiProvider>,
  );

describe('PlatformMark', () => {
  it('draws the Pluto icon when no mark is configured', () => {
    const { container } = renderMark({});
    const svg = container.querySelector('svg.sc-pluto-icon');
    expect(svg).not.toBeNull();
    // The planet photo and the bident, which the picked colour fills (CSS).
    expect(svg!.querySelector('image')).not.toBeNull();
    expect(svg!.querySelector('path')?.getAttribute('d')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders the configured mark as a decorative image', () => {
    const { container } = renderMark({
      app: { branding: { mark: '/branding/mark.svg' } },
    });
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('src')).toBe('/branding/mark.svg');
    // Decorative: the surrounding link/heading already names the product, so it
    // must not announce itself a second time.
    expect(img!.getAttribute('aria-hidden')).toBe('true');
    expect(img!.getAttribute('alt')).toBe('');
    expect(container.querySelector('svg')).toBeNull();
  });
});

describe('PixelSprite', () => {
  it('draws one rect per horizontal run and hides itself from assistive tech', () => {
    const { container } = render(<PixelSprite sprite={TEMPLE} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 16 16');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('fill')).toBe('currentColor');
    expect(svg.querySelectorAll('rect')).toHaveLength(
      spriteRects(TEMPLE).length,
    );
  });

  it('renders crisply rather than smoothed', () => {
    const { container } = render(<PixelSprite sprite={TEMPLE} />);
    expect(
      container.querySelector('svg')!.getAttribute('shape-rendering'),
    ).toBe('crispEdges');
  });
});

describe('CardHeader', () => {
  it('uses a section heading and permits a nested subsection heading', () => {
    const { container, rerender } = render(<CardHeader title="Summary" />);
    expect(container.querySelector('.sc-card-title')).toBeInstanceOf(
      HTMLHeadingElement,
    );
    expect(container.querySelector('h2')).toHaveTextContent('Summary');

    rerender(<CardHeader as="h3" title="Nested summary" />);
    expect(container.querySelector('h3')).toHaveTextContent('Nested summary');
  });
});

describe('Page', () => {
  const hebrew = {
    getAvailableLanguages: () => ({ languages: ['en', 'he'] }),
    getLanguage: () => ({ language: 'he' }),
    language$: () => ({
      subscribe: (onNext: (v: { language: string }) => void) => {
        onNext({ language: 'he' });
        return { unsubscribe: () => {} };
      },
    }),
  };
  const renderPage = (ui: React.ReactElement) =>
    render(
      <ApiProvider
        apis={TestApiRegistry.from([appLanguageApiRef, hebrew as never])}
      >
        {ui}
      </ApiProvider>,
    ).container.querySelector('.sc-page')!;

  it('mirrors a translated page in Hebrew', () => {
    const page = renderPage(<Page>content</Page>);
    expect(page).toHaveAttribute('lang', 'he');
    expect(page).toHaveAttribute('dir', 'rtl');
  });

  it('keeps an untranslated page left-to-right', () => {
    const page = renderPage(<Page ltr>content</Page>);
    expect(page).toHaveAttribute('dir', 'ltr');
  });
});

describe('Form primitives', () => {
  it('connects Field label, hint, and error via auto-generated ids', () => {
    render(
      <Field label="Cluster name" required hint="Lowercase only" error="Required">
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>,
    );
    const input = screen.getByLabelText(/Cluster name/i);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Lowercase only')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Required');
  });

  it('defaults Button type to button and Textarea to prose font unless mono is set', () => {
    const { container } = render(
      <>
        <Button>Save</Button>
        <Textarea aria-label="Note" />
        <Textarea aria-label="Code" mono />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute(
      'type',
      'button',
    );
    expect(screen.getByLabelText('Note')).not.toHaveClass('sc-textarea-mono');
    expect(screen.getByLabelText('Code')).toHaveClass('sc-textarea-mono');
    expect(container).toBeTruthy();
  });

  it('renders Dialog with semantic h2 heading, close button, and respects disableClose', () => {
    const onClose = jest.fn();
    const { rerender } = render(
      <Dialog open onClose={onClose} title="Confirm action" disableClose>
        Body
      </Dialog>,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Confirm action' }),
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    rerender(
      <Dialog open onClose={onClose} title="Confirm action">
        Body
      </Dialog>,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps focus on a second input inside Dialog across parent re-renders with new inline onClose callbacks', () => {
    const { rerender } = render(
      <Dialog open onClose={() => {}} title="Edit">
        <Input aria-label="First" />
        <Input aria-label="Second" />
      </Dialog>,
    );
    const second = screen.getByLabelText('Second');
    second.focus();
    expect(document.activeElement).toBe(second);

    // Re-render with a fresh inline callback (as happens on every keystroke).
    rerender(
      <Dialog open onClose={() => {}} title="Edit">
        <Input aria-label="First" />
        <Input aria-label="Second" defaultValue="a" />
      </Dialog>,
    );
    expect(document.activeElement).toBe(second);
  });
});
