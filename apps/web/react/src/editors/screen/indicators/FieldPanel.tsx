import { Button, FieldRow, ValueField } from '@w3d/ui';
import { analysisNumeric, readPath, record, writePath, type DataRecord } from '@w3d/screen-core';
import type { OptionSection } from '../basics/fields';
import { StructuredFields } from '../layout/Structured';
import { IconPicker } from '../icons/Picker';
import { MediaPicker } from '../../../features/media/Picker';
import { indicatorSections, ruleFields } from './fields';
import { newNumberRule, type IndicatorKey } from './defaults';

export type IndicatorEdit = (update: (option: DataRecord) => void, label: string) => boolean;
function Fields({
    value,
    sections,
    disabled,
    change
}: {
    value: DataRecord;
    sections: OptionSection[];
    disabled?: boolean;
    change: (path: (string | number)[], value: unknown, label: string) => void;
}) {
    return (
        <>
            {sections.map((section, index) => (
                <details
                    key={section.title}
                    open={index === 0}
                    className="screen-indicator-section"
                >
                    <summary>{section.title}</summary>
                    {section.fields.map((field) => {
                        if (
                            (field.path === 'defaultIcon' && value.iconType !== 'default') ||
                            (field.path === 'iconifyName' && value.iconType !== 'iconify') ||
                            (field.path === 'iconUrl' && value.iconType !== 'upload')
                        )
                            return null;
                        const path = field.path
                            .split('.')
                            .map((part) => (/^\d+$/.test(part) ? Number(part) : part));
                        return (
                            <div data-property-path={field.path} key={field.path}>
                                <FieldRow label={field.label}>
                                    <ValueField
                                        definition={{
                                            ...field,
                                            label: section.title + ' · ' + field.label
                                        }}
                                        disabled={disabled}
                                        value={readPath(value, path)}
                                        onValueCommit={(next) =>
                                            change(
                                                path,
                                                field.path === 'rotate' ? Number(next) : next,
                                                field.label
                                            )
                                        }
                                    />
                                </FieldRow>
                            </div>
                        );
                    })}
                </details>
            ))}
        </>
    );
}
export function IndicatorFields({
    kind,
    option,
    edit,
    projectId,
    disabled,
    data = true
}: {
    kind: IndicatorKey;
    option: DataRecord;
    edit: IndicatorEdit;
    projectId: string;
    disabled?: boolean;
    data?: boolean;
}) {
    const rules = Array.isArray(record(option.conditionalRender).rules)
        ? (record(option.conditionalRender).rules as unknown[])
        : [];
    const change = (path: (string | number)[], value: unknown, label: string) =>
        edit((draft) => writePath(draft, path, value), label);
    return (
        <div className="screen-indicator-fields">
            {data && kind !== 'Icon' && (
                <details className="screen-indicator-section">
                    <summary>静态数据</summary>
                    {kind === 'Number' &&
                    (option.dataset === null || typeof option.dataset !== 'object') ? (
                        <FieldRow label="数值">
                            <ValueField
                                definition={{
                                    label: '静态数据 · 数值',
                                    kind: 'number',
                                    nullable: true
                                }}
                                value={analysisNumeric(option.dataset)}
                                disabled={disabled}
                                onValueCommit={(value) => change(['dataset'], value, '静态数值')}
                            />
                        </FieldRow>
                    ) : (
                        <StructuredFields
                            label="静态数据"
                            value={option.dataset}
                            change={(value) => change(['dataset'], value, '静态数据')}
                            disabled={disabled}
                        />
                    )}
                </details>
            )}
            {kind === 'Icon' && (
                <IconPicker
                    value={String(option.dataset ?? '')}
                    color={String(option.color || '#7db7ff')}
                    disabled={disabled}
                    choose={(icon) => change(['dataset'], icon, '图标')}
                />
            )}
            <Fields
                value={option}
                sections={indicatorSections(kind)}
                disabled={disabled}
                change={change}
            />
            {kind === 'Number' && (
                <section className="screen-indicator-rules">
                    <FieldRow label="条件渲染">
                        <ValueField
                            definition={{ label: '条件渲染', kind: 'boolean' }}
                            value={record(option.conditionalRender).enabled}
                            disabled={disabled}
                            onValueCommit={(value) =>
                                change(['conditionalRender', 'enabled'], value, '条件渲染')
                            }
                        />
                    </FieldRow>
                    {rules.map((item, index) => {
                        const rule = record(item),
                            root = ['conditionalRender', 'rules', index];
                        const set = (path: (string | number)[], value: unknown, label: string) =>
                            edit((draft) => writePath(draft, [...root, ...path], value), label);
                        return (
                            <details
                                key={String(rule.id ?? index)}
                                className="screen-indicator-section"
                            >
                                <summary>规则 {index + 1}</summary>
                                <div className="screen-indicator-rule-tools">
                                    <Button
                                        size="sm"
                                        disabled={disabled || index === 0}
                                        onClick={() =>
                                            edit((draft) => {
                                                const list = record(draft.conditionalRender)
                                                    .rules as unknown[];
                                                [list[index - 1], list[index]] = [
                                                    list[index],
                                                    list[index - 1]
                                                ];
                                            }, '上移规则')
                                        }
                                    >
                                        上移规则
                                    </Button>
                                    <Button
                                        size="sm"
                                        disabled={disabled || index === rules.length - 1}
                                        onClick={() =>
                                            edit((draft) => {
                                                const list = record(draft.conditionalRender)
                                                    .rules as unknown[];
                                                [list[index], list[index + 1]] = [
                                                    list[index + 1],
                                                    list[index]
                                                ];
                                            }, '下移规则')
                                        }
                                    >
                                        下移规则
                                    </Button>
                                    <Button
                                        size="sm"
                                        disabled={disabled}
                                        onClick={() =>
                                            change(
                                                ['conditionalRender', 'rules'],
                                                rules.filter((_, i) => i !== index),
                                                '删除规则'
                                            )
                                        }
                                    >
                                        删除规则
                                    </Button>
                                </div>
                                <Fields
                                    value={rule}
                                    sections={ruleFields}
                                    disabled={disabled}
                                    change={set}
                                />
                                {rule.iconType === 'iconify' && (
                                    <IconPicker
                                        value={String(rule.iconifyName || '')}
                                        color={String(rule.iconColor || '#7db7ff')}
                                        disabled={disabled}
                                        choose={(value) => set(['iconifyName'], value, '规则图标')}
                                    />
                                )}
                                {rule.iconType === 'upload' && (
                                    <MediaPicker
                                        types={['IMAGE']}
                                        projectId={projectId}
                                        disabled={disabled}
                                        choose={(resource) =>
                                            edit(
                                                (draft) =>
                                                    writePath(
                                                        draft,
                                                        [...root, 'iconUrl'],
                                                        resource.url
                                                    ),
                                                '规则图片资源'
                                            )
                                        }
                                    />
                                )}
                            </details>
                        );
                    })}
                    <Button
                        size="sm"
                        disabled={disabled}
                        onClick={() =>
                            edit((draft) => {
                                const conditional = record(draft.conditionalRender);
                                conditional.rules = [
                                    ...(Array.isArray(conditional.rules) ? conditional.rules : []),
                                    newNumberRule()
                                ];
                                draft.conditionalRender = conditional;
                            }, '添加条件规则')
                        }
                    >
                        添加条件规则
                    </Button>
                </section>
            )}
        </div>
    );
}
