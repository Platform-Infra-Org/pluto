import {
  ADMIN_NAV_HREFS,
  navAudience,
  navItemVisible,
  orderNavItems,
} from './navVisibility';

describe('navItemVisible', () => {
  it('offers ordinary routes to everyone', () => {
    for (const isAdmin of [true, false, undefined]) {
      expect(navItemVisible('/catalog', isAdmin)).toBe(true);
      expect(navItemVisible('/requests', isAdmin)).toBe(true);
    }
  });

  it('hides the admin routes from non-admins, including while identity loads', () => {
    for (const href of ADMIN_NAV_HREFS) {
      expect(`${href}:${navItemVisible(href, false)}`).toBe(`${href}:false`);
      expect(`${href}:${navItemVisible(href, undefined)}`).toBe(
        `${href}:false`,
      );
      expect(`${href}:${navItemVisible(href, true)}`).toBe(`${href}:true`);
    }
  });

  it('offers the Admin tab to admins only', () => {
    expect(navItemVisible('/admin', false)).toBe(false);
    expect(navItemVisible('/admin', undefined)).toBe(false);
    expect(navItemVisible('/admin', true)).toBe(true);
  });

  it('never offers the visualizer, which lives under Admin settings', () => {
    expect(navItemVisible('/admin/visualizer', true)).toBe(false);
    expect(navItemVisible('/admin/visualizer', false)).toBe(false);
  });

  it('still hides the always-hidden routes from admins', () => {
    expect(navItemVisible('/catalog-graph', true)).toBe(false);
    expect(navItemVisible('/create', true)).toBe(false);
    expect(navItemVisible('/create', false)).toBe(false);
  });
});

describe('grafana-backed routes', () => {
  it('offers /dashboard only when grafana is configured', () => {
    for (const isAdmin of [true, false, undefined]) {
      expect(navItemVisible('/dashboard', isAdmin, { grafana: true })).toBe(
        true,
      );
      expect(navItemVisible('/dashboard', isAdmin, { grafana: false })).toBe(
        false,
      );
    }
  });

  it('hides /dashboard when nobody says whether grafana is configured', () => {
    // Absent argument means "not configured". A tab that appears and then
    // vanishes is worse than one that appears a beat late.
    expect(navItemVisible('/dashboard', true)).toBe(false);
  });

  it('leaves ordinary routes alone regardless of grafana', () => {
    expect(navItemVisible('/catalog', false, { grafana: false })).toBe(true);
    expect(navItemVisible('/requests', false, { grafana: false })).toBe(true);
  });
});

describe('admin overrides', () => {
  it('returns a default-hidden route to everyone, or to admins only', () => {
    expect(
      navItemVisible(
        '/api-docs',
        false,
        { grafana: false },
        { '/api-docs': 'all' },
      ),
    ).toBe(true);
    const admins = { '/catalog-import': 'admins' } as const;
    expect(
      navItemVisible('/catalog-import', false, { grafana: false }, admins),
    ).toBe(false);
    expect(
      navItemVisible('/catalog-import', undefined, { grafana: false }, admins),
    ).toBe(false);
    expect(
      navItemVisible('/catalog-import', true, { grafana: false }, admins),
    ).toBe(true);
  });

  it('hides an ordinary route from everyone, admins included', () => {
    const o = { '/catalog': 'nobody' } as const;
    expect(navItemVisible('/catalog', true, { grafana: false }, o)).toBe(false);
    expect(navItemVisible('/catalog', false, { grafana: false }, o)).toBe(
      false,
    );
  });

  it('never lets an override touch the Admin tab', () => {
    expect(navAudience('/admin', { '/admin': 'nobody' })).toBe('admins');
    expect(
      navItemVisible('/admin', false, { grafana: false }, { '/admin': 'all' }),
    ).toBe(false);
    expect(
      navItemVisible(
        '/admin',
        true,
        { grafana: false },
        { '/admin': 'nobody' },
      ),
    ).toBe(true);
  });

  it('keeps the Grafana tab hidden without Grafana, whatever the override', () => {
    expect(
      navItemVisible(
        '/dashboard',
        true,
        { grafana: false },
        { '/dashboard': 'all' },
      ),
    ).toBe(false);
  });

  it('falls back to the defaults for routes it does not name', () => {
    expect(
      navItemVisible(
        '/create',
        true,
        { grafana: false },
        { '/catalog': 'admins' },
      ),
    ).toBe(false);
    expect(navItemVisible('/requests', false, { grafana: false }, {})).toBe(
      true,
    );
  });
});

describe('orderNavItems', () => {
  const items = [
    { href: '/admin', title: 'Admin' },
    { href: '/quota', title: 'Quota' },
    { href: '/catalog', title: 'Catalog' },
    { href: '/requests', title: 'Requests' },
    { href: '/', title: 'Home' },
  ];
  const hrefs = (order?: string[]) =>
    orderNavItems(items, order).map(i => i.href);

  it('defaults to Home, Requests, the rest by title, Admin last', () => {
    expect(hrefs()).toEqual(['/', '/requests', '/catalog', '/quota', '/admin']);
  });

  it('follows a saved order; pages it does not name follow in default order', () => {
    expect(hrefs(['/quota', '/requests'])).toEqual([
      '/quota',
      '/requests',
      '/',
      '/catalog',
      '/admin',
    ]);
  });

  it('keeps Admin last even when the saved order puts it first', () => {
    expect(hrefs(['/admin', '/catalog'])[4]).toBe('/admin');
  });
});

describe('quota routes', () => {
  it('hides Quota unless quotas are enabled', () => {
    expect(navItemVisible('/quota', true, {})).toBe(false);
    expect(navItemVisible('/quota', true)).toBe(false);
    expect(navItemVisible('/quota', true, { quota: true })).toBe(true);
    expect(navItemVisible('/quota', true, {}, { '/quota': 'all' })).toBe(false);
    expect(navItemVisible('/dashboard', true, { grafana: false })).toBe(false);
  });
});
