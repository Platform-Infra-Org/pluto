import '@testing-library/jest-dom';
import { fireEvent, screen } from '@testing-library/react';
import { Link } from '@backstage/core-components';
import { renderInTestApp } from '@backstage/test-utils';
import { useLocation } from 'react-router-dom';
import { AppLayoutContent } from './AppLayoutContent';
import { useMaintenance } from './useMaintenance';
import { useIsAdmin } from './useIsAdmin';

jest.mock('./useMaintenance');
jest.mock('./useIsAdmin');
const mockMaintenance = useMaintenance as jest.MockedFunction<
  typeof useMaintenance
>;
const mockIsAdmin = useIsAdmin as jest.MockedFunction<typeof useIsAdmin>;

function renderLayout(path = '/create', content = <div>the form</div>) {
  return renderInTestApp(
    <AppLayoutContent nav={<nav>the sidebar</nav>} content={content} />,
    { routeEntries: [path] },
  );
}

/**
 * The app/layout override (theme.tsx) has to gate only its `content` input,
 * not the whole shell it hands to SidebarPage. MaintenanceGate.test.tsx
 * renders the gate on its own and cannot catch a regression here — wrapping
 * `nav` in with `content` would still pass every one of those assertions.
 * This renders the actual composition (nav + gated content together) that
 * ships, the way AppRootWrapperBlueprint's `children` did before the fix.
 */
describe('AppLayoutContent', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('keeps the nav mounted when maintenance replaces the content', async () => {
    mockMaintenance.mockReturnValue(true);
    mockIsAdmin.mockReturnValue(false);
    await renderLayout();
    expect(screen.getByText('the sidebar')).toBeInTheDocument();
    expect(screen.getByText('Maintenance')).toBeInTheDocument();
    expect(screen.queryByText('the form')).not.toBeInTheDocument();
  });

  it('keeps the nav mounted when maintenance is off', async () => {
    mockMaintenance.mockReturnValue(false);
    mockIsAdmin.mockReturnValue(false);
    await renderLayout();
    expect(screen.getByText('the sidebar')).toBeInTheDocument();
    expect(screen.getByText('the form')).toBeInTheDocument();
  });

  it('returns from the selected template form to the last request action', async () => {
    mockMaintenance.mockReturnValue(false);
    mockIsAdmin.mockReturnValue(false);
    await renderLayout(
      '/request-catalog?category=vm&resource=virtual-machine&operation=create',
      <Link to="/create/templates/default/provision-vm">Open template</Link>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Open template' }));

    const back = await screen.findByRole('link', {
      name: 'Back to previous page',
    });
    expect(back).toHaveAttribute(
      'href',
      '/request-catalog?category=vm&resource=virtual-machine&operation=create',
    );
  });

  it('falls back to the request catalog when a template form is opened directly', async () => {
    mockMaintenance.mockReturnValue(false);
    mockIsAdmin.mockReturnValue(false);
    await renderLayout('/create/templates/default/provision-vm');

    const back = await screen.findByRole('link', {
      name: 'Back to previous page',
    });
    expect(back).toHaveAttribute('href', '/request-catalog');
  });

  it('titles a template form with one visible h1', async () => {
    await renderLayout('/create/templates/default/provision-vm');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'provision-vm' }),
    ).toBeInTheDocument();
  });

  it.each(['/create', '/create/templates', '/create/'])(
    'sends the old template list %s to the request catalog',
    async path => {
      mockMaintenance.mockReturnValue(false);
      mockIsAdmin.mockReturnValue(false);
      const Where = () => <p>at {useLocation().pathname}</p>;
      await renderLayout(path, <Where />);

      expect(
        await screen.findByText('at /request-catalog'),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: 'Back to previous page' }),
      ).not.toBeInTheDocument();
    },
  );

  it('keeps a template search link on the list', async () => {
    mockMaintenance.mockReturnValue(false);
    mockIsAdmin.mockReturnValue(false);
    const Where = () => <p>at {useLocation().pathname}</p>;
    await renderLayout('/create/templates?filters%5Btext%5D=member', <Where />);
    expect(screen.getByText('at /create/templates')).toBeInTheDocument();
  });

  it('leaves the other scaffolder pages alone', async () => {
    mockMaintenance.mockReturnValue(false);
    mockIsAdmin.mockReturnValue(false);
    const Where = () => <p>at {useLocation().pathname}</p>;
    await renderLayout('/create/tasks', <Where />);
    expect(screen.getByText('at /create/tasks')).toBeInTheDocument();
  });

  it('shows the Template Editor button at the top of a template form for admins only', async () => {
    mockMaintenance.mockReturnValue(false);
    mockIsAdmin.mockReturnValue(false);
    const { unmount } = await renderLayout('/create/templates/default/provision-vm');
    expect(
      screen.queryByRole('link', { name: 'Template Editor' }),
    ).not.toBeInTheDocument();
    unmount();

    mockIsAdmin.mockReturnValue(true);
    await renderLayout('/create/templates/default/provision-vm');
    expect(
      await screen.findByRole('link', { name: 'Template Editor' }),
    ).toHaveAttribute('href', '/create/edit');
  });
});
