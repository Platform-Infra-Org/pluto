import {
  canExpand,
  descriptionId,
  getTemplate,
  getUiOptions,
  titleId,
  type ArrayFieldTemplateProps,
  type ObjectFieldTemplateProps,
} from '@rjsf/utils';
import { useAiLanguage } from './language';

/**
 * How the chat lays out a template's groups and lists: one column, every field
 * as wide as the chat at any depth. The scaffolder's own templates put a card
 * in a grid in a card at each level, made for a full page. Only the layout is
 * replaced: fields, widgets, checks and conditions stay the form's own.
 */

/** A list item's object: its list already wrote the heading. */
const isItem = (id: string) => /_\d+$/.test(id);

function FlatObject(props: ObjectFieldTemplateProps) {
  const { idSchema, uiSchema, registry, schema, title, description } = props;
  const { copy } = useAiLanguage();
  const options = getUiOptions(uiSchema);
  const Description = getTemplate<'DescriptionFieldTemplate'>(
    'DescriptionFieldTemplate',
    registry,
    options,
  );
  const heading = !isItem(idSchema.$id) && title;
  return (
    <div
      className="platform-ai-form-group"
      role={heading ? 'group' : undefined}
      aria-labelledby={heading ? titleId(idSchema) : undefined}
    >
      {heading && (
        <strong id={titleId(idSchema)}>
          <bdi dir="auto">{heading}</bdi>
        </strong>
      )}
      {description && (
        <Description
          id={descriptionId(idSchema)}
          description={description}
          schema={schema}
          uiSchema={uiSchema}
          registry={registry}
        />
      )}
      {props.properties.map(p => p.content)}
      {canExpand(schema, uiSchema, props.formData) && (
        <button
          type="button"
          className="platform-ai-form-add"
          disabled={props.disabled || props.readonly}
          onClick={props.onAddClick(schema)}
        >
          + {copy('Add', 'הוספה')}
        </button>
      )}
    </div>
  );
}

function FlatList(props: ArrayFieldTemplateProps) {
  const { idSchema, uiSchema, registry, schema, required } = props;
  const { copy } = useAiLanguage();
  const options = getUiOptions(uiSchema);
  const Description = getTemplate<'ArrayFieldDescriptionTemplate'>(
    'ArrayFieldDescriptionTemplate',
    registry,
    options,
  );
  const { MoveUpButton, MoveDownButton, CopyButton, RemoveButton } =
    registry.templates.ButtonTemplates;
  const title = options.title || props.title;
  const itemTitle = (schema.items as { title?: string })?.title || title;
  const off = props.disabled || props.readonly;
  return (
    <div
      className="platform-ai-form-list"
      role="group"
      aria-labelledby={titleId(idSchema)}
    >
      <strong id={titleId(idSchema)}>
        <bdi dir="auto">{title}</bdi>
        {required && <span className="platform-ai-form-required"> *</span>}
      </strong>
      <Description
        idSchema={idSchema}
        description={options.description || schema.description}
        schema={schema}
        uiSchema={uiSchema}
        registry={registry}
      />
      {props.items.map(({ key, index, children, ...item }) => {
        const itemOff = item.disabled || item.readonly;
        const button = { uiSchema: item.uiSchema, registry };
        const label = `${itemTitle} ${index + 1}`;
        // One plain value: the heading is its label.
        const plain = !['object', 'array'].includes(
          String((schema.items as { type?: string })?.type),
        );
        return (
          <div
            key={key}
            className={`platform-ai-form-item${plain ? ' is-plain' : ''}`}
            role="group"
            aria-label={label}
          >
            <div className="platform-ai-form-item-head">
              <strong>
                <bdi dir="auto">{label}</bdi>
              </strong>
              {item.hasToolbar && (
                <span>
                  {(item.hasMoveUp || item.hasMoveDown) && (
                    <>
                      <MoveUpButton
                        {...button}
                        disabled={itemOff || !item.hasMoveUp}
                        onClick={item.onReorderClick(index, index - 1)}
                      />
                      <MoveDownButton
                        {...button}
                        disabled={itemOff || !item.hasMoveDown}
                        onClick={item.onReorderClick(index, index + 1)}
                      />
                    </>
                  )}
                  {item.hasCopy && (
                    <CopyButton
                      {...button}
                      disabled={itemOff}
                      onClick={item.onCopyIndexClick(index)}
                    />
                  )}
                  {item.hasRemove && (
                    <RemoveButton
                      {...button}
                      disabled={itemOff}
                      onClick={item.onDropIndexClick(index)}
                    />
                  )}
                </span>
              )}
            </div>
            {children}
          </div>
        );
      })}
      {props.canAdd && (
        <button
          type="button"
          className="platform-ai-form-add"
          disabled={off}
          onClick={props.onAddClick}
        >
          + {copy('Add', 'הוספה')}: <bdi dir="auto">{itemTitle}</bdi>
        </button>
      )}
    </div>
  );
}

export const flatTemplates = {
  ObjectFieldTemplate: FlatObject,
  ArrayFieldTemplate: FlatList,
};
