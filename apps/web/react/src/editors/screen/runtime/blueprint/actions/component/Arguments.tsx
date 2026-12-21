import { record } from '@w3d/screen-core';
import { Checkbox, CommitTextField, FieldRow, NumericField, Select, VectorField } from '@w3d/ui';
import { DraftCode } from '../../DraftCode';
import { TreeField } from '../../parameters/TreeField';
import { type SceneActionComponent, type SceneMethod } from './model';
import { MeshArguments } from './Meshes';

export function MethodArguments({
    args,
    method,
    component,
    components,
    disabled,
    pending,
    change
}: {
    args: unknown[];
    method: SceneMethod;
    component?: SceneActionComponent;
    components: SceneActionComponent[];
    disabled: boolean;
    pending: (id: string, dirty: boolean) => void;
    change: (args: unknown[]) => void;
}) {
    const update = (index: number, value: unknown) => {
        const next = [...args];
        next[index] = value;
        change(next);
    };
    return (
        <>
            {(method.params || []).map((param, index) => {
                const label = String(param.title || param.name || '参数 ' + (index + 1)),
                    type = String(param.type || 'string');
                const value = args[index] === undefined ? param.defaultValue : args[index];
                const options = (Array.isArray(param.options) ? param.options : []).map((item, index) => ({
                    value: 'choice-' + index,
                    label: String(record(item).label ?? record(item).title ?? record(item).value ?? item),
                    data: record(item).value === undefined ? item : record(item).value
                }));
                let field;
                if (method.name === 'requestData' && param.name === 'sourceId') {
                    const selected = record(value).sourceId ?? value;
                    field = (
                        <TreeField
                            label={label}
                            value={(Array.isArray(selected) ? selected : selected ? [selected] : []).join(',')}
                            multiple
                            options={(Array.isArray(component?.dataSources) ? component.dataSources : [])
                                .map(record)
                                .map((item) => ({
                                    value: String(item.id || ''),
                                    label: String(item.name || item.id || '')
                                }))
                                .filter((item) => item.value)}
                            disabled={disabled}
                            change={(text) =>
                                update(
                                    index,
                                    value && typeof value === 'object' && !Array.isArray(value)
                                        ? { ...record(value), sourceId: text.split(',').filter(Boolean) }
                                        : text.split(',').filter(Boolean)
                                )
                            }
                        />
                    );
                } else if (param.uiType === 'mesh-multi-select' || (param.name === 'meshNames' && type === 'array')) {
                    field = (
                        <MeshArguments key={String(component?.value || '') + ':' + String(component?.modelLoaderId || '') + ':' + String(param.name || index)}
                            label={label} value={value} component={component} components={components}
                            disabled={disabled} change={(value) => update(index, value)} />
                    );
                } else if (options.length) {
                    field = (
                        <Select
                            label={label}
                            value={
                                options.find((item) => JSON.stringify(item.data) === JSON.stringify(value))?.value || ''
                            }
                            options={options}
                            placeholder="选择参数值"
                            disabled={disabled}
                            onValueChange={(key) => update(index, options.find((item) => item.value === key)!.data)}
                        />
                    );
                } else if (type === 'boolean') {
                    field = (
                        <Checkbox
                            aria-label={label}
                            checked={value === true ? true : value === false ? false : 'indeterminate'}
                            disabled={disabled}
                            onCheckedChange={(value) => update(index, value === true)}
                        />
                    );
                } else if (['number', 'integer', 'float'].includes(type)) {
                    field = (
                        <NumericField
                            aria-label={label}
                            value={value === null || value === undefined ? null : Number(value)}
                            min={typeof param.min === 'number' ? param.min : undefined}
                            max={typeof param.max === 'number' ? param.max : undefined}
                            step={typeof param.step === 'number' ? param.step : undefined}
                            disabled={disabled}
                            onValueCommit={(value) => update(index, value)}
                        />
                    );
                } else if (type === 'vector3' || type === 'vector2') {
                    const axes = type === 'vector2' ? ['x', 'y'] : ['x', 'y', 'z'];
                    field = (
                        <VectorField
                            label={label}
                            axes={axes.map((axis) => axis.toUpperCase())}
                            value={axes.map((axis, at) =>
                                Number(Array.isArray(value) ? (value[at] ?? 0) : (record(value)[axis] ?? 0))
                            )}
                            disabled={disabled}
                            onValueCommit={(next) =>
                                update(
                                    index,
                                    Array.isArray(value)
                                        ? next
                                        : {
                                              ...record(value),
                                              ...Object.fromEntries(axes.map((axis, at) => [axis, next[at]]))
                                          }
                                )
                            }
                        />
                    );
                } else if (
                    type === 'object' ||
                    type === 'array' ||
                    (type === 'any' && value !== null && typeof value === 'object')
                ) {
                    field = (
                        <DraftCode
                            label={label + ' JSON'}
                            value={value}
                            shape={type === 'array' || Array.isArray(value) ? 'array' : 'object'}
                            disabled={disabled}
                            pending={pending}
                            change={(value) => update(index, value)}
                        />
                    );
                } else {
                    field = (
                        <CommitTextField
                            label={label}
                            value={value}
                            disabled={disabled}
                            onValueCommit={(value) => update(index, value)}
                        />
                    );
                }
                return (
                    <FieldRow
                        key={String(param.name || index)}
                        label={label + (param.required ? ' *' : '')}
                        hint={String(param.description || '')}
                    >
                        {field}
                    </FieldRow>
                );
            })}
        </>
    );
}
