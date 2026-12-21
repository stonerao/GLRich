import { useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import {
    createDefaultStep,
    formatSourceLabel,
    formatStepSummary,
    mathOperatorOptions,
    numberMethodOptions,
    pathTreeOptions,
    stepTypeOptions,
    type ParameterTransformStep,
    type ParameterTransformType,
    type ParameterValueConfig
} from '@w3d/screen-core/blueprint';
import { Button, FieldRow, Select, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import { TreeField } from './TreeField';

export function ParameterTransforms({
    config,
    change,
    disabled,
    label = ''
}: {
    config: DataRecord;
    change: (patch: DataRecord) => void;
    disabled?: boolean;
    label?: string;
}) {
    const [nextType, setNextType] = useState<ParameterTransformType>('pick');
    const transforms = (Array.isArray(config.transforms) ? config.transforms : []).map(record);
    const update = (index: number, patch: DataRecord) =>
        change({ transforms: transforms.map((step, at) => (at === index ? { ...step, ...patch } : step)) });
    const move = (index: number, offset: number) => {
        const next = [...transforms];
        [next[index], next[index + offset]] = [next[index + offset], next[index]];
        change({ transforms: next });
    };
    const known = new Set<string>(stepTypeOptions.map((item) => item.value));
    return (
        <section className="parameter-transforms" aria-label={label + '数据转换'}>
            <header>
                <strong>数据转换</strong>
                <span className="muted">{transforms.length} 步</span>
            </header>
            <p className="muted">读取来源后按顺序转换，输出给后续动作。</p>
            <div className="parameter-transform-add">
                <Select
                    label={label + '新增转换类型'}
                    value={nextType}
                    options={stepTypeOptions}
                    disabled={disabled}
                    onValueChange={(value) => setNextType(value as ParameterTransformType)}
                />
                <Button
                    size="sm"
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => change({ transforms: [...transforms, createDefaultStep(nextType)] })}
                >
                    添加转换步骤
                </Button>
            </div>
            {transforms.map((step, index) => {
                const prefix = label + '步骤 ' + (index + 1) + ' ';
                const field = (name: string, definition: ValueFieldDefinition, fallback?: unknown) => (
                    <FieldRow key={name} label={definition.label}>
                        <ValueField
                            definition={{ ...definition, label: prefix + definition.label }}
                            value={step[name] === undefined ? fallback : step[name]}
                            disabled={disabled}
                            onValueCommit={(value) => update(index, { [name]: value })}
                        />
                    </FieldRow>
                );
                return (
                    <section className="parameter-transform-step" key={String(step.id || index)}>
                        <header>
                            <strong>步骤 {index + 1}</strong>
                            <Select
                                label={prefix + '转换类型'}
                                value={String(step.type || '')}
                                options={
                                    known.has(String(step.type))
                                        ? stepTypeOptions
                                        : [
                                              { value: String(step.type), label: '历史类型 ' + String(step.type) },
                                              ...stepTypeOptions
                                          ]
                                }
                                disabled={disabled}
                                onValueChange={(value) => {
                                    const replacement = createDefaultStep(value as ParameterTransformType);
                                    change({
                                        transforms: transforms.map((current, at) =>
                                            at === index
                                                ? { ...replacement, id: current.id || replacement.id }
                                                : current
                                        )
                                    });
                                }}
                            />
                        </header>
                        <div className="parameter-transform-order">
                            <Button
                                size="sm"
                                variant="ghost"
                                disabled={disabled || index === 0}
                                aria-label={prefix + '上移'}
                                onClick={() => move(index, -1)}
                            >
                                上移
                            </Button>
                            <Button
                                size="sm"
                                variant="ghost"
                                disabled={disabled || index === transforms.length - 1}
                                aria-label={prefix + '下移'}
                                onClick={() => move(index, 1)}
                            >
                                下移
                            </Button>
                            <Button
                                size="sm"
                                variant="ghost"
                                disabled={disabled}
                                aria-label={prefix + '删除'}
                                onClick={() => change({ transforms: transforms.filter((_, at) => at !== index) })}
                            >
                                删除
                            </Button>
                        </div>
                        {step.type === 'pick' && (
                            <FieldRow label="字段路径">
                                <TreeField
                                    label={prefix + '字段路径'}
                                    value={String(step.path || '')}
                                    options={pathTreeOptions}
                                    disabled={disabled}
                                    change={(path) => update(index, { path })}
                                />
                            </FieldRow>
                        )}
                        {step.type === 'numberFormat' && (
                            <>
                                {field(
                                    'method',
                                    { label: '格式化方式', kind: 'select', options: numberMethodOptions },
                                    'round'
                                )}
                                {field('precision', { label: '小数位', kind: 'number', min: 0, max: 12, step: 1 }, 2)}
                            </>
                        )}
                        {step.type === 'math' && (
                            <>
                                {field(
                                    'operator',
                                    { label: '运算', kind: 'select', options: mathOperatorOptions },
                                    'multiply'
                                )}
                                {field('operand', { label: '数值', kind: 'number' }, 1)}
                            </>
                        )}
                        {step.type === 'template' && (
                            <>
                                {field('template', { label: '文本模板', kind: 'multiline' }, '{{value}}')}
                                <p className="muted">
                                    {'支持 {{value}}、{{event.data.name}}、{{event.meta.point.x}}。'}
                                </p>
                            </>
                        )}
                        {step.type === 'fallback' && field('value', { label: '默认值', kind: 'text' }, '--')}
                        {step.type === 'expression' && (
                            <>
                                {field('expression', { label: '表达式', kind: 'multiline' }, 'value')}
                                <p className="muted">
                                    可用 value、event、data、meta、variables、pageParams、components、readPath。
                                </p>
                            </>
                        )}
                        {!known.has(String(step.type)) && (
                            <p className="muted">历史配置已保留，可在动作高级配置中编辑。</p>
                        )}
                    </section>
                );
            })}
            <p className="muted parameter-transform-preview" aria-label={label + '转换输出预览'}>
                {formatSourceLabel(config as unknown as ParameterValueConfig)} →{' '}
                {transforms.length
                    ? transforms.map((step) => formatStepSummary(step as unknown as ParameterTransformStep)).join(' → ')
                    : '直接输出'}
            </p>
        </section>
    );
}
