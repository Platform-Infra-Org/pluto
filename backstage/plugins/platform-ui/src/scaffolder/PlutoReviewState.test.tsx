import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { PlutoReviewState } from './PlutoReviewState';

describe('PlutoReviewState', () => {
  it('masks PlatformSecret with a fixed mask, formats booleans as Yes/No, resolves oneOf titles, and numbers nested arrays', () => {
    render(
      <PlutoReviewState
        schemas={[
          {
            title: 'Compute',
            schema: {},
            uiSchema: {},
            mergedSchema: {
              type: 'object',
              properties: {
                region: {
                  type: 'string',
                  title: 'Region',
                  oneOf: [{ const: 'eu-west-1', title: 'Europe (Ireland)' }],
                },
                apiKey: {
                  type: 'string',
                  title: 'API Key',
                  'ui:field': 'PlatformSecret',
                },
                hiddenField: {
                  type: 'string',
                  title: 'Hidden',
                  'ui:backstage': { review: { show: false } },
                },
                vms: {
                  type: 'array',
                  title: 'VMs',
                  items: {
                    type: 'object',
                    title: 'VM',
                    properties: {
                      cpu: { type: 'number', title: 'CPU' },
                      is_ip_static: { type: 'boolean', title: 'Static IP' },
                    },
                  },
                },
              },
            },
          },
        ]}
        formState={{
          region: 'eu-west-1',
          apiKey: '****',
          hiddenField: 'secret-internal',
          vms: [{ cpu: 4, is_ip_static: true }],
        }}
      />,
    );

    expect(screen.getByText('Europe (Ireland)')).toBeInTheDocument();
    expect(screen.getByText('••••••••')).toBeInTheDocument();
    expect(screen.queryByText('****')).not.toBeInTheDocument();
    expect(screen.queryByText('secret-internal')).not.toBeInTheDocument();
    expect(screen.getByText('VM 1')).toBeInTheDocument();
    expect(screen.getByText('Yes')).toBeInTheDocument();
  });

  it('renders Empty for cleared optional secrets instead of fake bullets, and resolves conditional dependencies branches', () => {
    render(
      <PlutoReviewState
        schemas={[
          {
            title: 'Credentials',
            schema: {},
            uiSchema: {},
            mergedSchema: {
              type: 'object',
              properties: {
                apiKey: {
                  type: 'string',
                  title: 'API Key',
                  'ui:field': 'PlatformSecret',
                },
                mode: { type: 'string', title: 'Mode' },
              },
              dependencies: {
                mode: {
                  oneOf: [
                    {
                      properties: {
                        mode: { const: 'basic' },
                        token: {
                          type: 'string',
                          title: 'Basic Token',
                          'ui:widget': 'password',
                        },
                      },
                    },
                    {
                      properties: {
                        mode: { const: 'advanced' },
                        token: {
                          type: 'string',
                          title: 'Advanced Secret',
                          'ui:widget': 'password',
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        ]}
        formState={{
          apiKey: '',
          mode: 'advanced',
          token: 'super-secret-value',
        }}
      />,
    );

    expect(screen.getByText('Empty')).toBeInTheDocument();
    expect(screen.getByText('Advanced Secret')).toBeInTheDocument();
    expect(screen.getByText('••••••••')).toBeInTheDocument();
    expect(screen.queryByText('super-secret-value')).not.toBeInTheDocument();
  });
});
