import '@testing-library/jest-dom';
import { fireEvent, screen, within } from '@testing-library/react';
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

it('credits the Platform team on the Pluto mark without renaming the home link', async () => {
  await renderInTestApp(<CustomNav navItems={navItems} />);
  const home = screen.getByRole('link', { name: 'Platform home' });
  expect(home.querySelector('.sc-nav-mark')).toHaveAttribute(
    'title',
    'Developed by the Platform team',
  );
});

it('gives the Pluto mark its credit in Hebrew when the language is Hebrew', async () => {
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
  const home = screen.getByRole('link', { name: 'עמוד הבית של Platform' });
  expect(home.querySelector('.sc-nav-mark')).toHaveAttribute(
    'title',
    'פותח ע״י צוות פלטפורם',
  );
});

it('names the language it switches to', async () => {
  // In English the button offers Hebrew; in Hebrew it offers English.
  await renderInTestApp(<CustomNav navItems={navItems} />);
  expect(document.querySelector('.sc-nav-language')).toHaveTextContent('עברית');
});

it('shortens "English" to "Eng" on the closed sidebar in Hebrew', async () => {
  localStorage.clear();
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
  const language = () => document.querySelector('.sc-nav-language');
  expect(language()).toHaveTextContent(/^English$/);
  fireEvent.click(document.querySelector('.sc-nav-toggle')!);
  expect(language()).toHaveTextContent(/^Eng$/);
});

it('puts sign out first and the owl last in the open footer', async () => {
  localStorage.clear(); // the test above leaves the sidebar collapsed
  await renderInTestApp(<CustomNav navItems={navItems} />);
  const footer = document.querySelector('.sc-nav-footer')!;
  expect(
    Array.from(footer.children).map(el => el.className.split(' ')[0]),
  ).toEqual(['sc-nav-sign-out', 'sc-nav-language', 'sc-nav-credit']);
});
