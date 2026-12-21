import { type DataRecord } from '@w3d/screen-core';
import {
    buildTreeSelectValue,
    parseComponentPropertyPath,
    parseTreeSelectValue,
    type TreeOption
} from '@w3d/screen-core/blueprint';
import { CommitTextField, FieldRow, Select } from '@w3d/ui';
import { useParameterOptions } from './Context';
import { ParameterTransforms } from './Transforms';
import { TreeField } from './TreeField';
import { BlueprintLiteralInput } from './Literal';

export const parameterSources = [
    { value: 'event', label: '事件数据' },
    { value: 'component', label: '组件属性' },
    { value: 'pageParam', label: '页面参数' },
    { value: 'variable', label: '页面变量' },
    { value: 'expression', label: '表达式' },
    { value: 'static', label: '静态值' }
];

export function sourceOptions(options: TreeOption[], type: string, excluded: readonly string[] = []): TreeOption[] {
    return options.flatMap((option) => {
        if (
            option.value.startsWith('component:') &&
            excluded.includes(parseComponentPropertyPath(option.value.slice('component:'.length)).componentId)
        )
            return [];
        const children = option.children ? sourceOptions(option.children, type, excluded) : undefined;
        return option.value.startsWith(type + ':') || children?.length ? [{ ...option, children }] : [];
    });
}

export interface ParameterValueLabels {
    sourceTypeLabel?: string;
    eventParamLabel?: string;
    eventParamPlaceholder?: string;
    eventParamHint?: string;
    componentPropLabel?: string;
    componentPropPlaceholder?: string;
    componentPropHint?: string;
    staticValueLabel?: string;
    staticValueType?: 'text' | 'textarea';
    staticValueRows?: number;
    staticValuePlaceholder?: string;
    staticValueHint?: string;
}

export function ParameterValue({
    config,
    change,
    disabled,
    prefix = '',
    transforms = true,
    defaultType = 'event',
    defaultValue = 'value',
    multiple = true,
    showSource = true,
    scalar = false,
    excludeComponents = [],
    targetComponents = [],
    labels = {}
}: {
    config: DataRecord;
    change: (patch: DataRecord) => void;
    disabled?: boolean;
    prefix?: string;
    transforms?: boolean;
    defaultType?: string;
    defaultValue?: string;
    multiple?: boolean;
    showSource?: boolean;
    scalar?: boolean;
    excludeComponents?: readonly string[];
    targetComponents?: readonly string[];
    labels?: ParameterValueLabels;
}) {
    const options = useParameterOptions(),
        type = String(config.sourceType ?? defaultType),
        value = String(config.sourceValue ?? defaultValue);
    const sourceValue = config.sourceValue;
    const literal = sourceValue === null || ['number', 'boolean'].includes(typeof sourceValue)
        ? sourceValue as number | boolean | null : value;
    const label =
        (type === 'component'
            ? labels.componentPropLabel
            : type === 'event'
              ? labels.eventParamLabel
              : type === 'static'
                ? labels.staticValueLabel
                : undefined) || prefix + '来源值';
    const placeholder =
        type === 'component'
            ? labels.componentPropPlaceholder
            : type === 'event'
              ? labels.eventParamPlaceholder
              : labels.staticValuePlaceholder;
    const hint =
        type === 'component'
            ? labels.componentPropHint
            : type === 'event'
              ? labels.eventParamHint
              : type === 'static'
                ? labels.staticValueHint
                : undefined;
    const selected = !value
        ? ''
        : type === 'component' && multiple
          ? value
                .split(',')
                .filter(Boolean)
                .map((path) => {
                    const parsed = parseComponentPropertyPath(path);
                    return 'component:' + parsed.componentId + (parsed.propertyPath ? ':' + parsed.propertyPath : '');
                })
                .join(',')
          : buildTreeSelectValue(type, value);
    return (
        <div className="parameter-value">
            {showSource && (
                <FieldRow label={labels.sourceTypeLabel || prefix + '值来源'}>
                    <Select
                        label={labels.sourceTypeLabel || prefix + '值来源'}
                        value={type}
                        options={parameterSources}
                        disabled={disabled}
                        onValueChange={(sourceType) => change({ sourceType, sourceValue: '' })}
                    />
                </FieldRow>
            )}
            {type === 'static' && scalar ? <BlueprintLiteralInput label={label} value={literal} disabled={disabled}
                change={sourceValue => change({ sourceValue })} /> : <FieldRow label={label} hint={hint}>
                {['static', 'expression'].includes(type) ? (
                    <CommitTextField
                        label={label}
                        value={value}
                        disabled={disabled}
                        multiline={type === 'expression' || labels.staticValueType === 'textarea'}
                        rows={type === 'static' ? (labels.staticValueRows ?? 3) : 4}
                        placeholder={placeholder}
                        onValueCommit={(sourceValue) => change({ sourceValue })}
                    />
                ) : (
                    <TreeField
                        label={label}
                        value={selected}
                        options={sourceOptions(options, type, [...excludeComponents, ...targetComponents])}
                        placeholder={placeholder}
                        multiple={type === 'component' && multiple}
                        disabled={disabled}
                        change={(next) => {
                            if (!next || (type === 'component' && multiple))
                                change({
                                    sourceType: type,
                                    sourceValue: next
                                        .split(',')
                                        .filter(Boolean)
                                        .map((value) => parseTreeSelectValue(value).sourceValue)
                                        .join(',')
                                });
                            else change(parseTreeSelectValue(next));
                        }}
                    />
                )}
            </FieldRow>}
            {type === 'component' && multiple && <p className="muted">按路径顺序读取第一个有效值，支持多选。</p>}
            {transforms && (
                <ParameterTransforms
                    config={{ ...config, sourceType: type, sourceValue: value }}
                    change={change}
                    disabled={disabled}
                    label={prefix}
                />
            )}
        </div>
    );
}
