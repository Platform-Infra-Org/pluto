import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import type { Entity } from '@backstage/catalog-model';
import { CatalogIdentityField, identityOption } from './CatalogIdentityField';

const entity = (value: Record<string, unknown>) => value as Entity;

describe('identityOption', () => {
  it('shows the user entity name and submits only that short name', () => {
    expect(
      identityOption(
        entity({
          kind: 'User',
          metadata: { namespace: 'default', name: 'gaia' },
          spec: { profile: { displayName: 'גאיה כהן' } },
        }),
      ),
    ).toEqual({ label: 'gaia', value: 'gaia' });
  });

  it('uses a catalog title for groups, without exposing their entity ref', () => {
    expect(
      identityOption(
        entity({
          kind: 'Group',
          metadata: {
            namespace: 'default',
            name: 'platform',
            title: 'Platform Engineering',
          },
          spec: { type: 'team' },
        }),
      ),
    ).toEqual({ label: 'Platform Engineering', value: 'platform' });
  });

  it('allows a template to choose a different visible field', () => {
    const user = entity({
      kind: 'User',
      metadata: { namespace: 'default', name: 'gaia' },
      spec: { profile: { displayName: 'גאיה כהן' } },
    });

    expect(identityOption(user, 'spec.profile.displayName')).toEqual({
      label: 'גאיה כהן',
      value: 'gaia',
    });
    expect(identityOption(user, 'entityRef')).toEqual({
      label: 'user:default/gaia',
      value: 'gaia',
    });
  });

  it('falls back to the simple name when no display name or title exists', () => {
    expect(
      identityOption(
        entity({
          kind: 'User',
          metadata: { namespace: 'default', name: 'gaia' },
          spec: {},
        }),
      ),
    ).toEqual({ label: 'gaia', value: 'gaia' });
  });
});

describe('CatalogIdentityField catalog-only switch', () => {
  const catalogUser = entity({
    kind: 'User',
    metadata: { namespace: 'default', name: 'gaia' },
    spec: { profile: { displayName: 'גאיה כהן' } },
  });

  function renderField(formData: string | undefined, onChange = jest.fn()) {
    const catalog = {
      getEntities: jest.fn(async () => ({ items: [catalogUser] })),
    };
    render(
      <TestApiProvider apis={[[catalogApiRef, catalog] as const] as never}>
        <CatalogIdentityField
          kind="User"
          formData={formData}
          onChange={onChange}
          schema={{ title: 'Member', description: 'Select a member' }}
          uiSchema={{ 'ui:options': { showCatalogOnlyToggle: true } }}
          idSchema={{ $id: 'member' }}
        />
      </TestApiProvider>,
    );
    return { catalog, onChange };
  }

  it('starts with free text disabled and only offers catalog users', async () => {
    const { catalog } = renderField(undefined);
    const toggle = screen.getByRole('switch', {
      name: 'Catalog-only selection',
    });

    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(
      await screen.findByRole('option', { name: 'gaia' }),
    ).toHaveValue('gaia');
    expect(catalog.getEntities).toHaveBeenCalledWith({
      filter: { kind: 'User', 'metadata.namespace': 'default' },
    });
  });

  it('can enable text entry, then clears arbitrary text when catalog-only is restored', async () => {
    const onChange = jest.fn();
    renderField(undefined, onChange);
    const toggle = screen.getByRole('switch', {
      name: 'Catalog-only selection',
    });

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'manual-user' },
    });
    expect(onChange).toHaveBeenLastCalledWith('manual-user');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(undefined));
  });
});
