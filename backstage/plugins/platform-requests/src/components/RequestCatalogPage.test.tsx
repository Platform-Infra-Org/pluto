import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Entity } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { appLanguageApiRef } from '@backstage/frontend-plugin-api';
import { TestApiProvider } from '@backstage/test-utils';
import { RequestCatalogPage } from './RequestCatalogPage';

function template(
  name: string,
  title: string,
  tags: string[],
  description?: string,
): Entity {
  return {
    apiVersion: 'scaffolder.backstage.io/v1beta3',
    kind: 'Template',
    metadata: {
      uid: `uid-${name}`,
      namespace: 'default',
      name,
      title,
      description,
      tags,
    },
  };
}

function renderCatalog(
  items: Entity[],
  initialEntry = '/request-catalog',
  language: 'en' | 'he' = 'en',
) {
  const languageApi = {
    getLanguage: () => ({ language }),
    setLanguage: jest.fn(),
    getAvailableLanguages: () => ({ languages: ['en', 'he'] }),
    language$: () => ({
      subscribe: (observer: ((v: { language: string }) => void) | { next?: (v: { language: string }) => void }) => {
        const fn = typeof observer === 'function' ? observer : observer.next;
        fn?.({ language });
        return { unsubscribe: jest.fn(), closed: false };
      },
    }),
  };
  const catalogApi = {
    getEntities: jest.fn().mockResolvedValue({ items }),
  };
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <TestApiProvider
        apis={[
          [catalogApiRef, catalogApi as any],
          [appLanguageApiRef, languageApi as any],
        ]}
      >
        <RequestCatalogPage />
      </TestApiProvider>
    </MemoryRouter>,
  );
}

const FIXTURES: Entity[] = [
  template(
    'create-postgres',
    'Create Postgres DB',
    ['create', 'db', 'postgres'],
    'Provision a managed Postgres instance.',
  ),
  template(
    'delete-postgres',
    'Delete Postgres DB',
    ['delete', 'db', 'postgres'],
    'Remove a Postgres instance.',
  ),
  template(
    'create-redis-ha',
    'Create Redis HA',
    ['create', 'db', 'redis'],
    'High-availability Redis cluster.',
  ),
  template(
    'create-redis-dev',
    'Create Redis Dev',
    ['create', 'db', 'redis'],
    'Single-node dev Redis.',
  ),
  template(
    'change-quota',
    'Change Quota',
    ['create', 'general', 'change-quota'],
    'Request higher CPU or memory quota.',
  ),
  template(
    'mystery-template',
    'Mystery Tool',
    ['misc'],
    'Unclassified template.',
  ),
];

describe('RequestCatalogPage', () => {
  it.each([
    ['en', 'Try automatic and manual IP assignment. The demo only logs the request.'],
    ['he', 'אפשר להתנסות בהקצאת כתובת IP אוטומטית וידנית. ההדגמה רק מתעדת את הבקשה ביומן.'],
  ] as const)('shows the VM demo description in %s', async (language, copy) => {
    renderCatalog(
      [
        template(
          'drop-hidden-demo',
          'Drop hidden values (demo)',
          ['create', 'vm', 'virtual-machine'],
          'Tick "Static IP" and compare the logs.',
        ),
      ],
      '/request-catalog?category=vm',
      language,
    );

    expect(await screen.findByText(copy)).toBeInTheDocument();
    expect(screen.queryByText(/Static IP/)).toBeNull();
  });

  it('renders Hebrew category titles without inline English subtitles', async () => {
    renderCatalog(FIXTURES, '/request-catalog', 'he');
    expect(await screen.findByText('מסדי נתונים')).toBeInTheDocument();
    expect(screen.queryByText('Databases')).toBeNull();
  });

  it('places Create and Delete directly on resource cards in Step 2', async () => {
    renderCatalog(FIXTURES, '/request-catalog?category=db', 'en');

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Choose a resource and action',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 2')).toBeInTheDocument();

    const postgresCard = screen
      .getByRole('heading', { level: 3, name: 'Postgres' })
      .closest('article')!;
    const createPg = within(postgresCard).getByRole('link', {
      name: 'Create Postgres',
    });
    const deletePg = within(postgresCard).getByRole('link', {
      name: 'Delete Postgres',
    });
    expect(createPg).toHaveAttribute(
      'href',
      '/create/templates/default/create-postgres',
    );
    expect(deletePg).toHaveAttribute(
      'href',
      '/create/templates/default/delete-postgres',
    );

    const redisCard = screen
      .getByRole('heading', { level: 3, name: 'Redis' })
      .closest('article')!;
    const createRedis = within(redisCard).getByRole('link', {
      name: 'Create Redis',
    });
    expect(createRedis).toHaveTextContent('Create(2)');
    expect(createRedis).toHaveAttribute(
      'href',
      '/request-catalog?category=db&resource=redis&operation=create',
    );
    expect(
      within(redisCard).queryByRole('link', { name: /Delete/ }),
    ).toBeNull();
  });

  it('links unclassified Other templates directly with Open and localizes actions in Hebrew', async () => {
    renderCatalog(FIXTURES, '/request-catalog?category=other', 'he');

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'בחירת משאב ופעולה',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('שלב 2 מתוך 2')).toBeInTheDocument();

    const openLink = screen.getByRole('link', { name: 'פתיחה Mystery Tool' });
    expect(openLink).toHaveAttribute(
      'href',
      '/create/templates/default/mystery-template',
    );
  });
});
