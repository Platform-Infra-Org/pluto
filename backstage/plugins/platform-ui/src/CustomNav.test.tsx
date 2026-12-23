import '@testing-library/jest-dom';
import { screen, within } from '@testing-library/react';
import { renderInTestApp } from '@backstage/test-utils';
import { CustomNav } from './CustomNav';

jest.mock('./useIsAdmin', () => ({ useIsAdmin: () => false }));
jest.mock('./navSettings', () => ({
  useNavSettings: () => undefined,
  setNavEntries: jest.fn(),
}));
jest.mock('./useUnreadNotifications', () => ({
  useUnreadNotifications: () => 7,
}));

const items = [
  { href: '/', title: 'Home', icon: <span>H</span> },
  { href: '/notifications', title: 'Notifications', icon: <span>N</span> },
];
const navItems = {
  rest: () => items,
};

it('puts the unread count on Notifications and sign out in the footer', async () => {
  await renderInTestApp(<CustomNav navItems={navItems} />);

  const notifications = screen.getByRole('link', { name: /Notifications/ });
  expect(within(notifications).getByText('7')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Sign out' }).closest('.sc-nav-footer'),
  ).not.toBeNull();
});
