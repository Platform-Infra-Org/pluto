import '@testing-library/jest-dom';
import { screen, within } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { appLanguageApiRef } from '@backstage/frontend-plugin-api';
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

it('credits 324 Ofek with the owl at the bottom of the sidebar', async () => {
  await renderInTestApp(<CustomNav navItems={navItems} />);
  const owl = screen.getByRole('img', { name: 'Developed by Ofek 324' });
  expect(owl.closest('.sc-nav-credit')).not.toBeNull();
  expect(owl.closest('.sc-nav-footer')?.parentElement).toBe(
    owl.closest('.sc-nav'),
  );
  expect(owl.getAttribute('transform')).toBeNull();
});

it('names the owl in Hebrew when the language is Hebrew', async () => {
  const hebrew = {
    getAvailableLanguages: () => ({ languages: ['en', 'he'] }),
    getLanguage: () => ({ language: 'he' }),
    language$: () => ({
      subscribe: () => ({ unsubscribe: () => {} }),
    }),
  };
  await renderInTestApp(
    <TestApiProvider apis={[[appLanguageApiRef, hebrew as never]]}>
      <CustomNav navItems={navItems} />
    </TestApiProvider>,
  );
  expect(
    screen.getByRole('img', { name: 'פותח ע״י אופק 324' }),
  ).toBeInTheDocument();
});
