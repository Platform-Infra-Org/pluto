import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { ConfigReader } from '@backstage/config';
import { configApiRef } from '@backstage/core-plugin-api';
import { TestApiProvider } from '@backstage/test-utils';
import { PlatformEvidenceCard } from './PlatformEvidenceCardV260';

const report = {
  kind: 'operator-report',
  title: 'Quota',
  source: 'Pluto',
  metrics: [],
  rows: [],
  note: 'note',
  more: false,
  href: '/quota',
} as const;

const renderCard = (enabled: boolean) =>
  render(
    <TestApiProvider
      apis={[
        [configApiRef, new ConfigReader({ platform: { quota: { enabled } } })],
      ]}
    >
      <PlatformEvidenceCard view={report as never} />
    </TestApiProvider>,
  );

describe('PlatformEvidenceCard quota link', () => {
  it('links to the quota page only when quotas are on', () => {
    renderCard(true);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/quota');
  });

  it('has no quota link when quotas are off', () => {
    renderCard(false);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

it('says nothing was changed when quotas were turned off before confirming', async () => {
  render(
    <TestApiProvider apis={[[configApiRef, new ConfigReader({})]]}>
      <PlatformEvidenceCard
        view={
          {
            kind: 'action-preview',
            challengeId: 'c',
            expiresAt: '2030-01-01T00:00:00Z',
            title: 'Set CPU',
            details: [],
            fields: [],
            requestIds: [],
            warning: 'w',
          } as never
        }
        onAction={async () => {
          throw Error('quota_disabled');
        }}
      />
    </TestApiProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
  expect(
    await screen.findByText('Quotas are turned off. Nothing was changed.'),
  ).toBeInTheDocument();
});

it.each([
  ['group:default/checkout', 'checkout'],
  ['group:partners/checkout', 'partners/checkout'],
])('names the team of a request, not its catalog ref: %s', (ref, name) => {
  const item = {
    id: 46,
    state: 'PENDING_APPROVAL',
    resource: 'git-resource/linux-demo',
    ownerGroup: ref,
  };
  render(
    <TestApiProvider apis={[[configApiRef, new ConfigReader({})]]}>
      <PlatformEvidenceCard
        view={{ kind: 'request-list', items: [item], source: 'Pluto' } as never}
      />
    </TestApiProvider>,
  );
  expect(screen.getByText(name)).toBeInTheDocument();
});

it('names the owner of a template, not its catalog ref', () => {
  const item = {
    ref: 'template:default/linux',
    title: 'Linux',
    description: '',
    owner: 'group:default/checkout',
  };
  render(
    <TestApiProvider apis={[[configApiRef, new ConfigReader({})]]}>
      <PlatformEvidenceCard
        view={
          { kind: 'template-list', items: [item], source: 'Catalog' } as never
        }
      />
    </TestApiProvider>,
  );
  expect(screen.getByText('checkout')).toBeInTheDocument();
});
