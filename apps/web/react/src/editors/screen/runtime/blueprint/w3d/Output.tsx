import type { ScreenDocument } from '@w3d/screen-core';
import type { BlueprintNodeData, W3DEventOutputMapping } from '@w3d/screen-core/blueprint';
import { Button, CommitTextField, FieldRow, Select } from '@w3d/ui';
import { TreeField } from '../parameters/TreeField';
import { optionLeaves } from '../parameters/options';
import { eventFieldOptions } from './model';

export function EventOutput({
    document,
    componentId,
    data,
    components,
    disabled,
    change
}: {
    document: ScreenDocument;
    componentId: string;
    data: BlueprintNodeData;
    components: Array<{ value: string; label: string }>;
    disabled: boolean;
    change: (mappings: W3DEventOutputMapping[]) => void;
}) {
    const mappings = data.w3dEventOutputMappings || [];
    const update = (index: number, value: Partial<W3DEventOutputMapping>) =>
        change(mappings.map((mapping, at) => (at === index ? { ...mapping, ...value } : mapping)));
    return (
        <section className="blueprint-fields">
            <h4>三维事件输出</h4>
            <p className="muted">运行时按顺序使用首个已配置字段，后续动作可读取其 value。</p>
            {mappings.map((mapping, index) => {
                const fields = eventFieldOptions(document, componentId, data, mapping.componentId);
                const path = mapping.sourcePath || mapping.outputPath;
                return (
                    <section className="blueprint-rule" key={index}>
                        <FieldRow
                            label={'来源三维组件 ' + (index + 1)}
                            hint="跟随当前过滤范围，或指定一个组件读取字段。"
                        >
                            <Select
                                label={'来源三维组件 ' + (index + 1)}
                                value={mapping.componentId || '__follow_filter__'}
                                options={[{ value: '__follow_filter__', label: '跟随过滤范围' }, ...components]}
                                disabled={disabled}
                                onValueChange={(componentId) =>
                                    update(index, {
                                        componentId: componentId === '__follow_filter__' ? undefined : componentId,
                                        sourcePath: '',
                                        outputPath: ''
                                    })
                                }
                            />
                        </FieldRow>
                        <FieldRow label={'输出字段 ' + (index + 1)}>
                            <TreeField
                                label={'输出字段 ' + (index + 1)}
                                value={path ? 'event:' + path : ''}
                                options={fields}
                                disabled={disabled}
                                change={(value) => {
                                    const path = value.replace(/^event:/, ''),
                                        option = optionLeaves(fields).find((item) => item.value === value);
                                    const sample = option?.sample;
                                    update(index, {
                                        sourcePath: path,
                                        outputPath: path,
                                        label: mapping.label || option?.label || path.split('.').pop() || '',
                                        type:
                                            (option?.type as W3DEventOutputMapping['type']) || mapping.type || 'string',
                                        sample:
                                            mapping.sample ??
                                            (sample === undefined || sample === null
                                                ? ''
                                                : typeof sample === 'object'
                                                  ? JSON.stringify(sample)
                                                  : String(sample))
                                    });
                                }}
                            />
                        </FieldRow>
                        <FieldRow label={'输出名称 ' + (index + 1)}>
                            <CommitTextField
                                label={'输出名称 ' + (index + 1)}
                                value={mapping.label}
                                disabled={disabled}
                                onValueCommit={(label) => update(index, { label })}
                            />
                        </FieldRow>
                        <p className="muted">
                            {mapping.type || 'string'}
                            {mapping.sample !== undefined && mapping.sample !== '' && ' · ' + String(mapping.sample)}
                        </p>
                        <Button
                            size="sm"
                            variant="ghost"
                            disabled={disabled}
                            onClick={() => change(mappings.filter((_, at) => at !== index))}
                        >
                            删除输出字段 {index + 1}
                        </Button>
                    </section>
                );
            })}
            <Button
                size="sm"
                variant="secondary"
                disabled={disabled}
                onClick={() => change([...mappings, { label: '', sourcePath: '', outputPath: '', type: 'string' }])}
            >
                添加输出字段
            </Button>
        </section>
    );
}
