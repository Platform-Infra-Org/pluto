import '@testing-library/jest-dom';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { mockApis, TestApiProvider } from '@backstage/test-utils';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { setNavEntries } from '@internal/plugin-platform-ui';
import { SidebarPage } from './SidebarPage';

function renderPage(saved: Record<string, string> = { '/catalog': 'nobody' }) {
  setNavEntries([
    { href: '/', title: 'Home' },
    { href: '/admin', title: 'Admin' },
    { href: '/api-docs', title: 'APIs' },
    { href: '/catalog', title: 'Catalog' },
    { href: '/dashboard', title: 'Dashboard' },
    { href: '/quota', title: 'Quota' },
    { href: '/requests', title: 'Requests' },
  ]);
  const fetch = jest.fn(async (_url: string, init?: RequestInit) => {
    const body = init?.body
      ? JSON.parse(String(init.body))
      : { overrides: saved, order: [] };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  render(
    <TestApiProvider
      apis={
        [
          [discoveryApiRef, { getBaseUrl: async () => 'http://pluto/api/pr' }],
          [fetchApiRef, { fetch }],
          [configApiRef, mockApis.config()],
        ] as never
      }
    >
      <MemoryRouter initialEntries={['/admin/sidebar']}>
        <SidebarPage />
      </MemoryRouter>
    </TestApiProvider>,
  );
  return fetch;
}

const toggle = (title: string) =>
  screen.getByRole('group', { name: `${title} shown to` });
const pressed = (title: string) =>
  within(toggle(title))
    .getAllByRole('button')
    .find(b => b.getAttribute('aria-pressed') === 'true')?.textContent;
const pick = (title: string, label: string) =>
  fireEvent.click(within(toggle(title)).getByRole('button', { name: label }));
const putBody = (fetch: jest.Mock) =>
  JSON.parse(
    String(fetch.mock.calls.find(([, i]) => i?.method === 'PUT')![1]!.body),
  );

describe('Admin › Sidebar visibility', () => {
  it('shows each page with its saved or default audience; Admin is fixed', async () => {
    renderPage();
    await screen.findByText('Catalog');
    expect(pressed('Catalog')).toBe('Nobody');
    expect(pressed('APIs')).toBe('Nobody'); // hidden by default
    expect(pressed('Requests')).toBe('All users');
    expect(pressed('Admin')).toBe('Admins only');
    within(toggle('Admin'))
      .getAllByRole('button')
      .forEach(b => expect(b).toBeDisabled());
    expect(
      screen.queryByRole('button', { name: /Move Admin/ }),
    ).not.toBeInTheDocument();
    // No Grafana configured: Dashboard could never show, so it is not listed.
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
  });

  it('saves only audiences that differ from the defaults, and tells the sidebar', async () => {
    const fetch = renderPage();
    const published = jest.fn();
    window.addEventListener('sc-nav-overrides', e =>
      published((e as CustomEvent).detail),
    );
    await screen.findByText('Catalog');
    pick('APIs', 'Admins only');
    pick('Catalog', 'All users'); // = default
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('button', { name: '✓ Saved' });
    expect(putBody(fetch).overrides).toEqual({ '/api-docs': 'admins' });
    expect(published).toHaveBeenCalledWith(
      expect.objectContaining({ overrides: { '/api-docs': 'admins' } }),
    );
  });

  it('reorders with the arrow keys and saves the whole order, Admin left out', async () => {
    const fetch = renderPage();
    await screen.findByText('Quota');
    fireEvent.keyDown(screen.getByRole('button', { name: /Move Quota/ }), {
      key: 'ArrowUp',
    });
    fireEvent.keyDown(screen.getByRole('button', { name: /Move Quota/ }), {
      key: 'ArrowUp',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('button', { name: '✓ Saved' });
    expect(putBody(fetch).order).toEqual([
      '/quota',
      '/',
      '/requests',
      '/api-docs',
      '/catalog',
    ]);
  });

  it('resets audiences and order to the defaults', async () => {
    const fetch = renderPage();
    await screen.findByText('Catalog');
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    await waitFor(() => expect(pressed('Catalog')).toBe('All users'));
    expect(putBody(fetch)).toEqual({ overrides: {}, order: [] });
  });

  it('previews both sidebars in a drawer, unsaved changes included', async () => {
    renderPage();
    await screen.findByText('Catalog');
    pick('APIs', 'Admins only');
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    const everyone = screen.getByRole('list', {
      name: 'Everyone else sidebar',
    });
    const admins = screen.getByRole('list', { name: 'Admins sidebar' });
    expect(within(everyone).queryByText('APIs')).not.toBeInTheDocument();
    expect(within(admins).getByText('APIs')).toBeInTheDocument();
    expect(within(admins).getByText('Admin')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Sidebar preview' }),
    ).not.toBeInTheDocument();
  });
});
