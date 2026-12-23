import {
  Card,
  CardHeader,
  CardBody,
  Checkbox,
  Field,
  Fieldset,
  Input,
  Select,
} from './components';
import { usePlutoLanguage } from './language';

export type GraphFiltersProps = {
  maxDepth: number;
  kinds: string[];
  relations: string[];
  direction: 'TB' | 'BT' | 'LR' | 'RL';
  curve: 'bezier' | 'smoothstep' | 'step' | 'straight';
  unidirectional: boolean;
  mergeRelations: boolean;
  availableKinds: string[];
  availableRelations: string[];
  onChange: (
    patch: Partial<
      Omit<
        GraphFiltersProps,
        'availableKinds' | 'availableRelations' | 'onChange'
      >
    >,
  ) => void;
};

/** Toggle `value` in/out of `selected` and hand the result to `onChange`. */
function toggle(selected: string[], value: string): string[] {
  return selected.includes(value)
    ? selected.filter(v => v !== value)
    : [...selected, value];
}

/**
 * Scrollable list of labelled checkboxes standing in for a multi-select —
 * this plugin has no multi-select component, and this filter panel doesn't
 * need one built for a single use.
 */
function CheckboxList({
  options,
  selected,
  onToggle,
}: {
  options: string[];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  const { t } = usePlutoLanguage();
  return (
    <div
      style={{
        maxHeight: 160,
        overflowY: 'auto',
        border: '1px solid hsl(var(--sc-border))',
        borderRadius: 'var(--sc-radius-sm)',
        padding: 8,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      {options.length === 0 && (
        <div className="sc-muted">{t('None available')}</div>
      )}
      {options.map(option => (
        <Checkbox
          key={option}
          checked={selected.includes(option)}
          onChange={() => onToggle(option)}
          label={
            <bdi dir="ltr" translate="no">
              {option}
            </bdi>
          }
        />
      ))}
    </div>
  );
}

export function GraphFilters({
  maxDepth,
  kinds,
  relations,
  direction,
  curve,
  unidirectional,
  mergeRelations,
  availableKinds,
  availableRelations,
  onChange,
}: GraphFiltersProps) {
  const { t } = usePlutoLanguage();
  return (
    <Card>
      <CardHeader title={t('Filters')} />
      <CardBody>
        <Field label={t('Max depth')}>
          {({ id }) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              placeholder={t('∞ Infinite')}
              value={Number.isFinite(maxDepth) ? maxDepth : ''}
              onChange={e => {
                const raw = e.target.value;
                if (raw === '') {
                  onChange({ maxDepth: Infinity });
                  return;
                }
                const parsed = Math.max(0, Math.floor(Number(raw)));
                if (Number.isFinite(parsed)) onChange({ maxDepth: parsed });
              }}
            />
          )}
        </Field>

        <Fieldset legend={t('Kinds')}>
          <CheckboxList
            options={availableKinds}
            selected={kinds}
            onToggle={value => onChange({ kinds: toggle(kinds, value) })}
          />
        </Fieldset>

        <Fieldset legend={t('Relations')}>
          <CheckboxList
            options={availableRelations}
            selected={relations}
            onToggle={value =>
              onChange({ relations: toggle(relations, value) })
            }
          />
        </Fieldset>

        <Field label={t('Direction')}>
          {({ id }) => (
            <Select
              id={id}
              value={direction}
              onChange={e =>
                onChange({
                  direction: e.target.value as GraphFiltersProps['direction'],
                })
              }
            >
              <option value="LR">{t('Left to right')}</option>
              <option value="RL">{t('Right to left')}</option>
              <option value="TB">{t('Top to bottom')}</option>
              <option value="BT">{t('Bottom to top')}</option>
            </Select>
          )}
        </Field>

        <Field label={t('Edge style')}>
          {({ id }) => (
            <Select
              id={id}
              value={curve}
              onChange={e =>
                onChange({
                  curve: e.target.value as GraphFiltersProps['curve'],
                })
              }
            >
              <option value="bezier">{t('Curved')}</option>
              <option value="smoothstep">{t('Smooth step')}</option>
              <option value="step">{t('Step')}</option>
              <option value="straight">{t('Straight')}</option>
            </Select>
          )}
        </Field>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Checkbox
            checked={unidirectional}
            onChange={e => onChange({ unidirectional: e.target.checked })}
            label={t('Simplified')}
          />
          <Checkbox
            checked={mergeRelations}
            onChange={e => onChange({ mergeRelations: e.target.checked })}
            label={t('Merge relations')}
          />
        </div>
      </CardBody>
    </Card>
  );
}
