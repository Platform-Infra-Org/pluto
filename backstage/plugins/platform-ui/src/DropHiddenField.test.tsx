import { fireEvent, render, screen } from '@testing-library/react';
import Form from '@rjsf/core';
import validator from '@rjsf/validator-ajv8';
import { createSchemaUtils } from '@rjsf/utils';
import { DropHiddenFieldComponent, dropHidden } from './DropHiddenField';

const S = { type: 'string' } as const;
/** `flag` false shows `off` fields, true shows `on` fields — the template pattern. */
const toggle = (flag: string, off: object, on: object) => ({
  [flag]: {
    oneOf: [
      { properties: { [flag]: { const: false }, ...off } },
      { properties: { [flag]: { const: true }, ...on } },
    ],
  },
});

function renderList(itemSchema: object, formData: object[], withField = true) {
  const onChange = jest.fn();
  render(
    <Form
      validator={validator}
      schema={{ type: 'object', properties: { items: { type: 'array', items: itemSchema as any } } }}
      uiSchema={withField ? { items: { 'ui:field': 'PlatformDropHidden' } } : {}}
      fields={{ PlatformDropHidden: DropHiddenFieldComponent as any }}
      formData={{ items: formData }}
      onChange={e => onChange(e.formData)}
    />,
  );
  const last = () => onChange.mock.calls[onChange.mock.calls.length - 1][0];
  return { last };
}

describe('PlatformDropHidden', () => {
  const vm = {
    type: 'object',
    properties: {
      cpu: { type: 'number' },
      netmask: { type: 'number' },
      is_ip_static: { type: 'boolean', title: 'Static IP', default: false },
      disks: { type: 'array', items: { type: 'object', properties: { size_gb: { type: 'number' } } } },
    },
    dependencies: toggle('is_ip_static', { network_address: S }, { ip_address: S, default_gateway: S }),
  };

  it('control: without the field, RJSF keeps the hidden values (the bug)', () => {
    const { last } = renderList(
      vm,
      [{ cpu: 4, netmask: 24, is_ip_static: true, ip_address: '10.0.0.15', default_gateway: '10.0.0.1' }],
      false,
    );
    fireEvent.click(screen.getByLabelText('Static IP'));
    expect(last().items[0]).toMatchObject({ is_ip_static: false, ip_address: '10.0.0.15' });
  });

  it('drops the IP fields when static is switched off, keeping everything else', () => {
    const { last } = renderList(vm, [
      { cpu: 4, netmask: 24, is_ip_static: true, ip_address: '10.0.0.15', default_gateway: '10.0.0.1', disks: [{ size_gb: 80 }] },
    ]);
    fireEvent.click(screen.getByLabelText('Static IP'));
    expect(last().items).toEqual([
      { cpu: 4, netmask: 24, is_ip_static: false, disks: [{ size_gb: 80 }] },
    ]);
  });

  it('drops network_address when static is switched on', () => {
    const { last } = renderList(vm, [
      { cpu: 2, netmask: 16, is_ip_static: false, network_address: '10.1.0.0' },
    ]);
    fireEvent.click(screen.getByLabelText('Static IP'));
    // `disks: []` is RJSF filling the array default, not something we add.
    expect(last().items).toEqual([{ cpu: 2, netmask: 16, is_ip_static: true, disks: [] }]);
  });

  it('works for a different template with different field names and two toggles', () => {
    const pg = {
      type: 'object',
      properties: {
        version: S,
        is_ip_static: { type: 'boolean', title: 'Static IP', default: false },
        is_ha: { type: 'boolean', title: 'HA', default: false },
      },
      dependencies: {
        ...toggle('is_ip_static', { subnet: S }, { ha_ip: S, vip_ip: S }),
        ...toggle('is_ha', {}, { replicas: { type: 'number' } }),
      },
    };
    const { last } = renderList(pg, [
      { version: '16', is_ip_static: true, ha_ip: 'h', vip_ip: 'v', is_ha: true, replicas: 3 },
    ]);
    fireEvent.click(screen.getByLabelText('HA'));
    expect(last().items).toEqual([
      { version: '16', is_ip_static: true, ha_ip: 'h', vip_ip: 'v', is_ha: false },
    ]);
    fireEvent.click(screen.getByLabelText('Static IP'));
    expect(last().items).toEqual([
      { version: '16', is_ip_static: false, is_ha: false },
    ]);
  });

  // The redis-config-demo pattern: a multi-select of option names, and each
  // option's own field appearing (if/then on `contains`) only while it is picked.
  describe('object with a multi-select that reveals fields', () => {
    const pick = (key: string, field: object) => ({
      if: { required: ['options'], properties: { options: { contains: { const: key } } } },
      then: { properties: { [key]: field } },
    });
    const schema = {
      type: 'object',
      properties: {
        options: { type: 'array', uniqueItems: true, items: { enum: ['a.size', 'b.enabled'] } },
      },
      allOf: [pick('a.size', { type: 'string' }), pick('b.enabled', { type: 'boolean' })],
    };
    const su = createSchemaUtils(validator, schema as any);

    it('keeps the value of every picked option', () => {
      const v = { options: ['a.size', 'b.enabled'], 'a.size': '20Gi', 'b.enabled': false };
      expect(dropHidden(su as any, schema, v)).toEqual(v);
    });

    it('drops an option\'s value once it is unpicked', () => {
      expect(
        dropHidden(su as any, schema, { options: ['b.enabled'], 'a.size': '20Gi', 'b.enabled': true }),
      ).toEqual({ options: ['b.enabled'], 'b.enabled': true });
    });
  });
});
