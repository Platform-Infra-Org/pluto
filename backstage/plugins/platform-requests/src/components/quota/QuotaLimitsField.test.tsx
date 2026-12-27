import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfigReader } from '@backstage/config';
import { configApiRef } from '@backstage/core-plugin-api';
import { TestApiProvider } from '@backstage/test-utils';
import { platformConfigApiRef, QuotaView } from '../../platformConfigApi';
import {
  limitErrors,
  QuotaLimitsFieldComponent,
  validateQuotaLimits,
} from './QuotaLimitsField';

const LOCATION = 'core/net/us-east/a';
const CURRENT = { cpuCores: 20, memoryGib: 64, storageGib: 500 };
const QUOTAS: QuotaView[] = [
  {
    location: LOCATION,
    label: 'us-east › a',
    limits: CURRENT,
    used: { cpuCores: 14, memoryGib: 40, storageGib: null, syncedAt: null },
    usageStale: false,
  },
];

const QUOTA_ON = new ConfigReader({ platform: { quota: { enabled: true } } });

function renderField(
  root: Record<string, unknown>,
  formData?: Record<string, unknown>,
  getQuotas: jest.Mock = jest.fn(async () => QUOTAS),
  config = QUOTA_ON,
) {
  const api = { getQuotas };
  const onChange = jest.fn();
  const props = {
    formData,
    onChange,
    schema: { title: 'New limits' },
    idSchema: { $id: 'root_limits' },
    registry: { formContext: { formData: root } },
  };
  const view = render(
    <TestApiProvider
      apis={
        [
          [platformConfigApiRef, api],
          [configApiRef, config],
        ] as never
      }
    >
      <QuotaLimitsFieldComponent {...(props as any)} />
    </TestApiProvider>,
  );
  return { api, onChange, view, props };
}

describe('QuotaLimits field', () => {
  it('says quotas are off and asks for nothing', () => {
    const { api } = renderField(
      { project: 'payments', location: LOCATION },
      undefined,
      jest.fn(),
      new ConfigReader({}),
    );
    expect(screen.getByText('Quotas are turned off')).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(api.getQuotas).not.toHaveBeenCalled();
  });

  it('asks for a project and location before showing anything', () => {
    const { api } = renderField({ project: 'payments' });
    expect(
      screen.getByText('Pick a project and location to see the current quota.'),
    ).toBeInTheDocument();
    expect(api.getQuotas).not.toHaveBeenCalled();
  });

  it('shows the current limit beside each input', async () => {
    const { api } = renderField({ project: 'payments', location: LOCATION });
    expect(await screen.findByText('current 20')).toBeInTheDocument();
    expect(api.getQuotas).toHaveBeenCalledWith('payments');
    expect(screen.getByText('current 64')).toBeInTheDocument();
    expect(screen.getByText('current 500')).toBeInTheDocument();
  });

  it('prefills the inputs with the current limits', async () => {
    const { onChange } = renderField({
      project: 'payments',
      location: LOCATION,
    });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(CURRENT));
  });

  it('prefills when the form starts the field as an empty object', async () => {
    const { onChange } = renderField(
      { project: 'payments', location: LOCATION },
      {},
    );
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(CURRENT));
  });

  it('keeps values already typed for the same project and location', async () => {
    const typed = { cpuCores: 32, memoryGib: 64, storageGib: 500 };
    const { onChange } = renderField(
      { project: 'payments', location: LOCATION },
      typed,
    );
    await screen.findByText('current 20');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText('CPU (cores)')).toHaveValue(32);
    expect(screen.getByLabelText('CPU (cores)')).toHaveAttribute('min', '20');
  });

  it('flags a value below the current limit inline', async () => {
    const typed = { cpuCores: 8, memoryGib: 64, storageGib: 500 };
    renderField({ project: 'payments', location: LOCATION }, typed);
    expect(
      await screen.findByText("Can't be lower than the current 20 cores"),
    ).toBeInTheDocument();
  });

  it('ignores anything that is not a whole number', async () => {
    const typed = { cpuCores: 20, memoryGib: 64, storageGib: 500 };
    const { onChange } = renderField(
      { project: 'payments', location: LOCATION },
      typed,
    );
    await screen.findByText('current 20');
    for (const bad of ['-5', '2.5', '1e3']) {
      fireEvent.change(screen.getByLabelText('CPU (cores)'), {
        target: { value: bad },
      });
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  it('passes typed numbers up', async () => {
    const typed = { cpuCores: 20, memoryGib: 64, storageGib: 500 };
    const { onChange } = renderField(
      { project: 'payments', location: LOCATION },
      typed,
    );
    await screen.findByText('current 20');
    fireEvent.change(screen.getByLabelText('Memory (GiB)'), {
      target: { value: '128' },
    });
    expect(onChange).toHaveBeenLastCalledWith({ ...typed, memoryGib: 128 });
  });
});

describe('QuotaLimits field when the location changes', () => {
  it('keeps the inputs on screen while the new quota loads', async () => {
    let release: (q: QuotaView[]) => void = () => {};
    const getQuotas = jest
      .fn()
      .mockResolvedValueOnce(QUOTAS)
      .mockImplementationOnce(
        () => new Promise<QuotaView[]>(r => (release = r)),
      );
    const { view, props } = renderField(
      { project: 'payments', location: LOCATION },
      CURRENT,
      getQuotas,
    );
    await screen.findByText('current 20');
    view.rerender(
      <TestApiProvider
        apis={
          [
            [platformConfigApiRef, { getQuotas }],
            [configApiRef, QUOTA_ON],
          ] as never
        }
      >
        <QuotaLimitsFieldComponent
          {...(props as any)}
          registry={{
            formContext: {
              formData: { project: 'checkout', location: LOCATION },
            },
          }}
        />
      </TestApiProvider>,
    );
    expect(screen.queryByText('Loading…')).toBeNull();
    expect(screen.getByLabelText('CPU (cores)')).toBeInTheDocument();
    release([{ ...QUOTAS[0], limits: { ...CURRENT, cpuCores: 40 } }]);
    expect(await screen.findByText('current 40')).toBeInTheDocument();
  });
});

describe('QuotaLimits field after a failed fetch', () => {
  it('still offers the inputs, integers only, with no minimum', async () => {
    const { onChange } = renderField(
      { project: 'payments', location: LOCATION },
      undefined,
      jest.fn().mockRejectedValue(new Error('config API 500')),
    );
    expect(await screen.findByText('config API 500')).toBeInTheDocument();
    const cpu = screen.getByLabelText('CPU (cores)');
    expect(cpu).not.toHaveAttribute('min');
    expect(screen.queryByText(/^current /)).toBeNull();
    fireEvent.change(cpu, { target: { value: '3' } });
    expect(onChange).toHaveBeenLastCalledWith({ cpuCores: 3 });
  });
});

describe('limitErrors', () => {
  it('names every value below current', () => {
    expect(
      limitErrors({ cpuCores: 4, memoryGib: 64, storageGib: 100 }, CURRENT),
    ).toEqual([
      "CPU (cores): Can't be lower than the current 20 cores",
      "Storage (GiB): Can't be lower than the current 500 GiB",
    ]);
  });

  it('accepts equal and higher values', () => {
    expect(limitErrors({ ...CURRENT, cpuCores: 40 }, CURRENT)).toEqual([]);
  });

  it('rejects non-integers, negatives and blanks', () => {
    expect(
      limitErrors({ cpuCores: 2.5, memoryGib: -1 } as never, undefined),
    ).toEqual([
      'CPU (cores): Must be a whole number, 0 or more',
      'Memory (GiB): Must be a whole number, 0 or more',
      'Storage (GiB): Must be a whole number, 0 or more',
    ]);
  });
});

describe('validateQuotaLimits', () => {
  const run = async (data: unknown, formData: Record<string, unknown>) => {
    const errors: string[] = [];
    await validateQuotaLimits(
      data as never,
      { addError: (e: string) => errors.push(e) } as never,
      {
        apiHolder: {
          get: () => ({ getQuotas: async () => QUOTAS }),
        },
        formData,
        schema: {},
      } as never,
    );
    return errors;
  };

  it('blocks a decrease against the live quota', async () => {
    expect(
      await run(
        { cpuCores: 10, memoryGib: 64, storageGib: 500 },
        { project: 'payments', location: LOCATION },
      ),
    ).toEqual(["CPU (cores): Can't be lower than the current 20 cores"]);
  });

  it('accepts a raise', async () => {
    expect(
      await run(
        { cpuCores: 30, memoryGib: 64, storageGib: 500 },
        { project: 'payments', location: LOCATION },
      ),
    ).toEqual([]);
  });
});
