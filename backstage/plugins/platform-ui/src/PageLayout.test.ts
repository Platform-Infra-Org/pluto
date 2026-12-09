import { activeTab, backCrumb } from './PageLayout';

describe('activeTab', () => {
  it('picks the longest tab that prefixes the path', () => {
    const tabs = ['/create', '/create/tasks'];
    expect(activeTab('/create/tasks/123', tabs)).toBe('/create/tasks');
    expect(activeTab('/create/templates/x', tabs)).toBe('/create');
  });

  it('does not match a sibling that merely shares a prefix', () => {
    expect(activeTab('/settings-old', ['/settings'])).toBeUndefined();
  });
});

describe('backCrumb', () => {
  const c = (href: string) => ({ href, label: href });

  it('offers no way back from a page or one of its tabs', () => {
    expect(backCrumb([c('/settings')], [])).toBeUndefined();
    expect(backCrumb([c('/settings'), c('/settings/general')], [])).toBeUndefined();
  });

  it('offers the parent of a nested item', () => {
    expect(backCrumb([c('/a'), c('/a/b'), c('/a/b/c')], [])).toEqual(c('/a/b'));
  });

  it('leaves it out when the parent is already a tab', () => {
    expect(
      backCrumb([c('/create'), c('/create/templates'), c('/x')], ['/create/templates']),
    ).toBeUndefined();
  });
});
