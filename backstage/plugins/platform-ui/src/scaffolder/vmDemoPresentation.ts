import type { StepperProps } from '@backstage/plugin-scaffolder-react/alpha';
import type { JsonObject, JsonValue } from '@backstage/types';

export function isVmNetworkDemo(namespace: string, name: string) {
  return namespace === 'default' && name === 'drop-hidden-demo';
}

function object(value: JsonValue | undefined): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

/** Adapt the local regression demo's presentation at the Scaffolder boundary. */
export function presentVmDemo(
  manifest: StepperProps['manifest'],
  t: (text: string) => string,
): StepperProps['manifest'] {
  function vmList(list: JsonObject, title: string, removesPreviousIp: boolean) {
    const item = object(list.items);
    const fields = object(item.properties);
    const mode = object(fields.is_ip_static);
    const disks = object(fields.disks);
    const disk = object(disks.items);
    const dependencies = object(item.dependencies);
    const ipDependency = object(dependencies.is_ip_static);

    if (mode.type !== 'boolean' || !Array.isArray(ipDependency.oneOf)) {
      return list;
    }

    const options = [
      t('Automatic from a network segment'),
      t('Enter an IP address manually'),
    ];
    const networkLabels = {
      network_address: 'Network segment',
      ip_address: 'IP address',
      default_gateway: 'Default gateway',
    };

    return {
      ...list,
      title: t(title),
      items: {
        ...item,
        title: t('VM'),
        'ui:order': [
          'cpu',
          'is_ip_static',
          'network_address',
          'ip_address',
          'netmask',
          'default_gateway',
          'disks',
          '*',
        ],
        'ui:options': {
          ...object(item['ui:options']),
          sectionTitles: {
            cpu: t('Compute'),
            is_ip_static: t('Network'),
            disks: t('Storage'),
          },
          removesPreviousIp,
          reviewFallbackNames: Object.fromEntries(
            Object.entries(networkLabels).map(([key, label]) => [key, t(label)]),
          ),
        },
        properties: {
          ...fields,
          cpu: { ...object(fields.cpu), title: t('CPU cores') },
          netmask: { ...object(fields.netmask), title: t('Prefix length') },
          is_ip_static: {
            ...mode,
            title: t('IP address assignment'),
            'ui:widget': 'radio',
            oneOf: [
              { const: false, title: options[0] },
              { const: true, title: options[1] },
            ],
          },
          disks: {
            ...disks,
            title: t('Disks'),
            items: {
              ...disk,
              title: t('Disk'),
              properties: {
                ...object(disk.properties),
                size_gb: {
                  ...object(object(disk.properties).size_gb),
                  title: t('Disk size (GB)'),
                },
              },
            },
          },
        },
        dependencies: {
          ...dependencies,
          is_ip_static: {
            ...ipDependency,
            oneOf: ipDependency.oneOf.map(value => {
              const branch = object(value);
              const properties = object(branch.properties);
              return {
                ...branch,
                properties: {
                  ...properties,
                  ...Object.fromEntries(
                    Object.entries(networkLabels)
                      .filter(([key]) => key in properties)
                      .map(([key, label]) => [
                        key,
                        {
                          ...object(properties[key]),
                          title: t(label),
                          ...(key === 'network_address' && {
                            description: t(
                              'In a real request, the platform finds an available IP in this segment during provisioning.',
                            ),
                          }),
                          ...(key === 'ip_address' && {
                            description: t('Enter an available IP address.'),
                          }),
                        },
                      ]),
                  ),
                },
              };
            }),
          },
        },
      },
    };
  }

  return {
    ...manifest,
    title: t('VM network settings demo'),
    description: t(
      'Add a VM to each list, enter a manual IP address and gateway, then switch to automatic assignment. Compare the results in Review. This demo only logs the values.',
    ),
    steps: manifest.steps.map(step => {
      const properties = object(step.schema.properties);
      if (!properties.items || !properties.items_plain) return step;
      return {
        ...step,
        title: t('VMs to create'),
        schema: {
          ...step.schema,
          properties: {
            ...properties,
            items: vmList(object(properties.items), 'Current IP settings only', true),
            items_plain: vmList(
              object(properties.items_plain),
              'Previous IP settings retained',
              false,
            ),
          },
        },
      };
    }),
  };
}
