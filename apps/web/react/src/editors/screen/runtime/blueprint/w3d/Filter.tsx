import type {
    BlueprintNodeData,
    W3DTargetFilterConfig,
    W3DTargetFilterMode,
    W3DTargetBusinessRule
} from '@w3d/screen-core/blueprint';
import { Button, Checkbox, CommitTextField, FieldRow, Select } from '@w3d/ui';
import type { TreeOption } from '@w3d/screen-core/blueprint';
import { TreeField } from '../parameters/TreeField';

export function EventFilter({
    value,
    components,
    fields,
    disabled,
    change
}: {
    value: BlueprintNodeData['w3dTargetFilter'];
    components: Array<{ value: string; label: string; type: string }>;
    fields: TreeOption[];
    disabled: boolean;
    change: (value: W3DTargetFilterConfig) => void;
}) {
    const filter: W3DTargetFilterConfig = { enabled: false, mode: 'all', ...value };
    const patch = (value: Partial<W3DTargetFilterConfig>) => change({ ...filter, ...value });
    const rules = filter.businessRules || [];
    const updateRule = (index: number, value: Partial<W3DTargetBusinessRule>) =>
        patch({ businessRules: rules.map((rule, at) => (at === index ? { ...rule, ...value } : rule)) });
    return (
        <section className="blueprint-fields">
            <h4>触发目标过滤</h4>
            <FieldRow label="过滤模式">
                <Select
                    label="过滤模式"
                    value={filter.mode}
                    disabled={disabled}
                    options={[
                        { value: 'all', label: '全部' },
                        { value: 'component', label: '指定三维组件' },
                        { value: 'componentType', label: '指定组件类型' },
                        { value: 'modelNode', label: '指定模型节点' },
                        { value: 'businessData', label: '业务字段匹配' }
                    ]}
                    onValueChange={(mode) => patch({ mode: mode as W3DTargetFilterMode, enabled: mode !== 'all' })}
                />
            </FieldRow>
            {filter.mode !== 'all' && (
                <FieldRow label="启用过滤">
                    <Checkbox
                        aria-label="启用过滤"
                        checked={filter.enabled}
                        disabled={disabled}
                        onCheckedChange={(value) => patch({ enabled: value === true })}
                    />
                </FieldRow>
            )}
            {filter.mode === 'component' && (
                <FieldRow label="三维组件">
                    <TreeField
                        label="三维组件"
                        value={(filter.componentIds || []).join(',')}
                        options={components}
                        multiple
                        disabled={disabled}
                        change={(value) => patch({ componentIds: value.split(',').filter(Boolean) })}
                    />
                </FieldRow>
            )}
            {filter.mode === 'componentType' && (
                <FieldRow label="三维组件类型">
                    <TreeField
                        label="三维组件类型"
                        value={(filter.componentTypes || []).join(',')}
                        options={[...new Set(components.map((item) => item.type).filter(Boolean))].map((type) => ({
                            value: type,
                            label: type
                        }))}
                        multiple
                        disabled={disabled}
                        change={(value) => patch({ componentTypes: value.split(',').filter(Boolean) })}
                    />
                </FieldRow>
            )}
            {filter.mode === 'modelNode' &&
                (['nodePaths', 'meshNames', 'objectUuids'] as const).map((key, index) => {
                    const label = ['模型节点路径', 'Mesh 名称', '对象 UUID'][index];
                    return (
                        <FieldRow key={key} label={label} hint="每行一项，保留完整名称。">
                            <CommitTextField
                                label={label}
                                value={(filter[key] || []).join('\n')}
                                multiline
                                rows={3}
                                disabled={disabled}
                                onValueCommit={(value) =>
                                    patch({
                                        [key]: value
                                            .split('\n')
                                            .map((item) => item.trim())
                                            .filter(Boolean)
                                    })
                                }
                            />
                        </FieldRow>
                    );
                })}
            {filter.mode === 'businessData' && (
                <>
                    <p className="muted">所有规则都匹配时触发。</p>
                    {rules.map((rule, index) => (
                        <section className="blueprint-rule" key={index}>
                            <FieldRow label={'业务字段 ' + (index + 1)}>
                                <TreeField
                                    label={'业务字段 ' + (index + 1)}
                                    value={rule.field ? 'event:' + rule.field.replace(/^event:/, '') : ''}
                                    options={fields}
                                    disabled={disabled}
                                    change={(field) => updateRule(index, { field: field.replace(/^event:/, '') })}
                                />
                            </FieldRow>
                            <FieldRow label={'匹配方式 ' + (index + 1)}>
                                <Select
                                    label={'匹配方式 ' + (index + 1)}
                                    value={rule.operator}
                                    options={[
                                        { value: 'eq', label: '等于' },
                                        { value: 'neq', label: '不等于' },
                                        { value: 'contains', label: '包含' }
                                    ]}
                                    disabled={disabled}
                                    onValueChange={(operator) =>
                                        updateRule(index, { operator: operator as W3DTargetBusinessRule['operator'] })
                                    }
                                />
                            </FieldRow>
                            <FieldRow label={'匹配值 ' + (index + 1)}>
                                <CommitTextField
                                    label={'匹配值 ' + (index + 1)}
                                    value={rule.value}
                                    disabled={disabled}
                                    onValueCommit={(value) => updateRule(index, { value })}
                                />
                            </FieldRow>
                            <Button
                                size="sm"
                                variant="ghost"
                                disabled={disabled}
                                onClick={() => patch({ businessRules: rules.filter((_, at) => at !== index) })}
                            >
                                删除业务规则 {index + 1}
                            </Button>
                        </section>
                    ))}
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={disabled}
                        onClick={() =>
                            patch({ businessRules: [...rules, { field: 'data.id', operator: 'eq', value: '' }] })
                        }
                    >
                        添加业务规则
                    </Button>
                </>
            )}
        </section>
    );
}
