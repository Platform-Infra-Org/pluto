import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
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
