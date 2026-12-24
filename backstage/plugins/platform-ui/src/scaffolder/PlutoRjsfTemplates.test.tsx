import '@testing-library/jest-dom';
import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import Form from '@rjsf/core';
import validator from '@rjsf/validator-ajv8';
import {
  plutoRjsfTemplates,
  summarizeArrayItem,
} from './PlutoRjsfTemplates';

const VM_SCHEMA = {
  type: 'object' as const,
  properties: {
    vms: {
      type: 'array' as const,
      title: 'VMs',
      items: {
        type: 'object' as const,
        title: 'VM',
        required: ['cpu'],
        properties: {
          cpu: { type: 'number' as const, title: 'CPU', default: 2 },
          netmask: { type: 'number' as const, title: 'Netmask', default: 24 },
          is_ip_static: {
            type: 'boolean' as const,
            title: 'Static IP',
            default: false,
          },
          disks: {
            type: 'array' as const,
            title: 'Disks',
            items: {
              type: 'object' as const,
              title: 'Disk',
              properties: {
                size_gb: {
                  type: 'number' as const,
                  title: 'Size (GB)',
                  default: 80,
                },
              },
            },
          },
        },
      },
    },
    tags: {
      type: 'array' as const,
      title: 'Tags',
      items: { type: 'string' as const, title: 'Tag' },
    },
  },
};

function Harness({ initial }: { initial: Record<string, unknown> }) {
  const [formData, setFormData] = useState(initial);
  return (
    <Form
      validator={validator}
      schema={VM_SCHEMA}
      formData={formData}
      templates={plutoRjsfTemplates}
      onChange={e => setFormData(e.formData)}
    />
  );
}

describe('PlutoRjsfTemplates', () => {
  it('opens the first object array item by default and collapses subsequent pre-filled items with a 1-line summary', () => {
    render(
      <Harness
        initial={{
          vms: [
            { cpu: 2, netmask: 24, is_ip_static: false, disks: [] },
            {
              cpu: 8,
              netmask: 16,
              is_ip_static: true,
              disks: [{ size_gb: 100 }],
            },
          ],
          tags: ['alpha'],
        }}
      />,
    );

    const vm1Toggle = screen.getByRole('button', { name: /VM 1/i });
    const vm2Toggle = screen.getByRole('button', { name: /VM 2/i });

    expect(vm1Toggle).toHaveAttribute('aria-expanded', 'true');
    expect(vm2Toggle).toHaveAttribute('aria-expanded', 'false');
    expect(vm2Toggle).toHaveTextContent('CPU: 8 · Netmask: 16 · Static IP · 1 disk');

    // Expanding VM 2 reveals its fields.
    fireEvent.click(vm2Toggle);
    expect(vm2Toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('auto-opens a newly added array item and shows labeled empty-state add buttons', () => {
    render(<Harness initial={{ vms: [], tags: [] }} />);

    expect(screen.getAllByText('No items yet')).toHaveLength(2);
    const addVm = screen.getByRole('button', { name: /Add VM/i });
    fireEvent.click(addVm);

    const vm1Toggle = screen.getByRole('button', { name: /VM 1/i });
    expect(vm1Toggle).toHaveAttribute('aria-expanded', 'true');

    // Adding a second VM auto-opens it too.
    fireEvent.click(screen.getByRole('button', { name: /Add VM/i }));
    const vm2Toggle = screen.getByRole('button', { name: /VM 2/i });
    expect(vm2Toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('renders primitive string arrays inline without collapsible card wrappers', () => {
    const { container } = render(
      <Harness initial={{ vms: [], tags: ['team-a', 'team-b'] }} />,
    );

    const rows = container.querySelectorAll('.sc-rjsf-primitive-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByDisplayValue('team-a')).toBeInTheDocument();
  });

  it('uses Add item when the array heading describes the group', () => {
    render(
      <Form
        validator={validator}
        schema={{
          type: 'array',
          title: 'With PlatformDropHidden',
          items: { type: 'object', properties: { cpu: { type: 'number' } } },
        }}
        templates={plutoRjsfTemplates}
      />,
    );

    expect(screen.getByText('With PlatformDropHidden')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add item' })).toBeVisible();
  });

  it('summarizes object items while omitting secrets and false booleans', () => {
    const summary = summarizeArrayItem(
      {
        cpu: 4,
        is_ip_static: false,
        secret: 'super-secret',
        region: 'eu-west',
      },
      {
        type: 'object',
        properties: {
          cpu: { type: 'number', title: 'CPU' },
          is_ip_static: { type: 'boolean', title: 'Static IP' },
          secret: { type: 'string', title: 'Token' },
          region: {
            type: 'string',
            title: 'Region',
            oneOf: [{ const: 'eu-west', title: 'Europe West' }],
          },
        },
      },
      { secret: { 'ui:field': 'PlatformSecret' } },
      false,
      s => s,
    );
    expect(summary).toBe('CPU: 4 · Europe West');
  });
});
