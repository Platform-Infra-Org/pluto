import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TestApiProvider } from '@backstage/test-utils';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { setNavEntries } from '@internal/plugin-platform-ui';
import { SidebarPage } from './SidebarPage';

function renderPage(saved: Record<string, string> = { '/catalog': 'nobody' }) {
  setNavEntries([
    { href: '/admin', title: 'Admin' },
    { href: '/api-docs', title: 'APIs' },
    { href: '/catalog', title: 'Catalog' },
    { href: '/requests', title: 'Requests' },
  ]);
  const fetch = jest.fn(async (_url: string, init?: RequestInit) => {
    const overrides = init?.body
      ? JSON.parse(String(init.body)).overrides
      : saved;
    return new Response(JSON.stringify({ overrides }), { status: 200 });
  });
  render(
    <TestApiProvider
      apis={
        [
          [discoveryApiRef, { getBaseUrl: async () => 'http://pluto/api/pr' }],
          [fetchApiRef, { fetch }],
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

const select = (title: string) =>
  screen.getByLabelText(`${title} shown to`) as HTMLSelectElement;

describe('Admin › Sidebar visibility', () => {
  it('shows each page with its saved or default audience; Admin is fixed', async () => {
    renderPage();
    await screen.findByText('Catalog');
    expect(select('Catalog').value).toBe('nobody');
    expect(select('APIs').value).toBe('nobody'); // hidden by default
    expect(select('Requests').value).toBe('all');
    expect(select('Admin').value).toBe('admins');
    expect(select('Admin')).toBeDisabled();
  });

  it('saves only what differs from the defaults and tells the sidebar', async () => {
    const fetch = renderPage();
    const published = jest.fn();
    window.addEventListener('sc-nav-overrides', e =>
      published((e as CustomEvent).detail),
    );
    await screen.findByText('Catalog');
    fireEvent.change(select('APIs'), { target: { value: 'admins' } });
    fireEvent.change(select('Catalog'), { target: { value: 'all' } }); // = default
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('button', { name: '✓ Saved' });
    const put = fetch.mock.calls.find(([, i]) => i?.method === 'PUT')!;
    expect(JSON.parse(String(put[1]!.body))).toEqual({
      overrides: { '/api-docs': 'admins' },
    });
    expect(published).toHaveBeenCalledWith({ '/api-docs': 'admins' });
  });

  it('resets to the defaults', async () => {
    const fetch = renderPage();
    await screen.findByText('Catalog');
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    await waitFor(() => expect(select('Catalog').value).toBe('all'));
    const put = fetch.mock.calls.find(([, i]) => i?.method === 'PUT')!;
    expect(JSON.parse(String(put[1]!.body))).toEqual({ overrides: {} });
  });
});
