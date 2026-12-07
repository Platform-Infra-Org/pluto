import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { ConfigReader } from '@backstage/config';
import { configApiRef } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { MemoryRouter } from 'react-router-dom';
import { Request } from '@internal/plugin-platform-common';
import { CleanupWarning, CleanupRelationships } from './CleanupWarning';

it('explains partial provisioning and admin approval without inventing a failure cause', () => {
  render(<CleanupWarning />);
  expect(screen.getByLabelText('Cleanup warning')).toHaveTextContent(
    'complete or only partially configured',
  );
  expect(screen.getByLabelText('Cleanup warning')).toHaveTextContent(
    'Platform admin approval is required.',
  );
});
it('links existing root and nested entities while retaining missing resource IDs as plain text', async () => {
  const request: Pick<Request, 'cleanupTargets'> = {
    cleanupTargets: [
      {
        resourceName: 'vm1',
        resourceType: 'linux-vm',
        resourceOwnerRefs: [],
        argoSubmit: { workflowTemplate: 'delete-vm' },
        requestJson: {
          children: {
            resource_id: 'vm1',
            a_record: { resource_id: 'vm1-a', children: 'NONE' },
            cname: { resource_id: 'vm1-cname', children: 'NONE' },
          },
        },
      },
      {
        resourceName: 'orphan-a',
        resourceType: 'dns-a-record',
        resourceOwnerRefs: [],
        argoSubmit: { workflowTemplate: 'delete-dns' },
        requestJson: { resource_id: 'orphan-a', children: 'NONE' },
      },
    ],
  };
  const catalog = {
    getEntitiesByRefs: jest.fn(
      async ({ entityRefs }: { entityRefs: string[] }) => ({
        items: entityRefs.map(ref =>
          ['resource:default/vm1', 'resource:default/vm1-a'].includes(ref)
            ? {
                apiVersion: 'backstage.io/v1alpha1',
                kind: 'Resource',
                metadata: {
                  name: ref.split('/')[1],
                  namespace: 'default',
                  title: 'Catalog resource',
                },
              }
            : undefined,
        ),
      }),
    ),
  };
  render(
    <MemoryRouter>
      <TestApiProvider
        apis={[
          [catalogApiRef, catalog],
          [configApiRef, new ConfigReader({})],
        ]}
      >
        <CleanupRelationships request={request} />
      </TestApiProvider>
    </MemoryRouter>,
  );
  const region = screen.getByRole('region', {
    name: 'Resources related to cleanup',
  });
  expect(region).toHaveTextContent('2 DELETE requests for root resources');
  expect(within(region).getAllByText('vm1', { exact: true })).toHaveLength(1);
  expect(region).toHaveTextContent('vm1-a');
  expect(region).toHaveTextContent('vm1-cname');
  expect(region).toHaveTextContent('orphan-a');
  expect(region).toHaveTextContent('do not receive separate DELETE requests');
  expect(
    await within(region).findByRole('link', { name: 'vm1-a' }),
  ).toHaveAttribute('href', '/catalog/default/resource/vm1-a');
  expect(within(region).getByRole('link', { name: 'vm1' })).toHaveAttribute(
    'href',
    '/catalog/default/resource/vm1',
  );
  expect(
    within(region).queryByRole('link', { name: 'vm1-cname' }),
  ).not.toBeInTheDocument();
  expect(catalog.getEntitiesByRefs).toHaveBeenCalledTimes(1);
  expect(catalog.getEntitiesByRefs.mock.calls[0][0].entityRefs).toEqual([
    'resource:default/orphan-a',
    'resource:default/vm1',
    'resource:default/vm1-a',
    'resource:default/vm1-cname',
  ]);
});
