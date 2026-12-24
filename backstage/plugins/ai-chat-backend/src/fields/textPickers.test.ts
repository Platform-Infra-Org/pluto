import { handlerFor } from './handlers';
import { context, spec } from './testContext';
import { textPickersHandler as handler } from './textPickers';

const { ctx } = context();
const check = (s: ReturnType<typeof spec>, value: string) =>
  handler.validate(s, value, ctx);

describe('text pickers', () => {
  it('are registered and offer no choices', () => {
    for (const name of [
      'EntityNamePicker',
      'RepoUrlPicker',
      'RepoOwnerPicker',
      'RepoBranchPicker',
    ])
      expect(handlerFor(spec(name))).toBe(handler);
    expect(handler.kind(spec('EntityNamePicker'))).toBe('name');
    expect(handler.kind(spec('RepoUrlPicker'))).toBe('repo');
    expect(handler.choices).toBeUndefined();
  });

  it('applies the entity name rule', async () => {
    const s = spec('EntityNamePicker');
    await expect(check(s, 'My_app.v2-x')).resolves.toBeUndefined();
    for (const bad of ['-a', 'a-', 'a b', 'a'.repeat(64)])
      await expect(check(s, bad)).resolves.toMatch(/start and end/);
  });

  it('checks a repository location against the allowed lists', async () => {
    const s = spec('RepoUrlPicker', {
      allowedHosts: ['github.com'],
      allowedOwners: ['acme'],
      allowedRepos: ['api'],
    });
    await expect(
      check(s, 'github.com?owner=acme&repo=api'),
    ).resolves.toBeUndefined();
    await expect(check(s, 'evil.com?owner=acme&repo=api')).resolves.toBe(
      'host must be one of: github.com',
    );
    await expect(check(s, 'github.com?owner=other&repo=api')).resolves.toBe(
      'owner must be one of: acme',
    );
    await expect(check(s, 'github.com?owner=acme&repo=web')).resolves.toBe(
      'repo must be one of: api',
    );
    for (const bad of [
      'github.com?owner=acme',
      'github.com?repo=api',
      'evil.com@github.com?owner=acme&repo=api',
      'https://github.com/acme/api',
      'nonsense',
    ])
      await expect(check(s, bad)).resolves.toMatch(/repository location/);
  });

  it('allows a project in place of an owner', async () => {
    const s = spec('RepoUrlPicker', { allowedProjects: ['PLT'] });
    await expect(
      check(s, 'bitbucket.local?project=PLT&repo=api'),
    ).resolves.toBeUndefined();
    await expect(check(s, 'bitbucket.local?project=X&repo=api')).resolves.toBe(
      'project must be one of: PLT',
    );
  });

  it('needs an owner when the template allows only some owners', async () => {
    const s = spec('RepoUrlPicker', { allowedOwners: ['acme'] });
    await expect(
      check(s, 'bitbucket.local?project=PLT&repo=api'),
    ).resolves.toBe('owner must be one of: acme');
  });

  it('checks repository owners and branches', async () => {
    const owner = spec('RepoOwnerPicker', {
      allowedOwners: ['acme'],
      excludedOwners: ['old'],
    });
    await expect(check(owner, 'acme')).resolves.toBeUndefined();
    await expect(check(owner, 'zed')).resolves.toBe(
      'owner must be one of: acme',
    );
    await expect(
      check(spec('RepoOwnerPicker', { excludedOwners: ['old'] }), 'old'),
    ).resolves.toMatch(/valid/);
    const branch = spec('RepoBranchPicker');
    await expect(check(branch, 'main')).resolves.toBeUndefined();
    await expect(check(branch, '')).resolves.toMatch(/valid/);
  });
});
