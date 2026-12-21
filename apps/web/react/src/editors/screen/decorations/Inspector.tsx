import { useState } from 'react';
import { FieldRow, ValueField } from '@w3d/ui';
import { componentText, readPath, writePath } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../types';
import { applyDecorField, decorSections } from './fields';
import { decorDefaults, type DecorKey } from './defaults';
import { BorderTypePicker } from './BorderTypePicker';

export function DecorInspector({ component, session, disabled }: ScreenInspectorProps) {
    const [error, setError] = useState(''),
        key = (component.key || component.chartConfig?.key) as DecorKey,
        values = { ...decorDefaults[key].option, ...component.option };
    return (
        <div className="screen-decor-inspector">
            {decorSections(key, values).map((section) => (
                <section key={section.title}>
                    <h3>{section.title}</h3>
                    {section.fields.map((field) => {
                        const path = field.path
                                .split('.')
                                .map((part) => (/^\d+$/.test(part) ? Number(part) : part)),
                            stored = readPath(values, path);
                        const value =
                            field.path === 'dataset' &&
                            stored !== null &&
                            typeof stored === 'object'
                                ? componentText(component)
                                : stored;
                        const commit = (value: unknown) => {
                            try {
                                session.updateComponent(
                                    component.id,
                                    (draft) => writePath(draft.option, path, applyDecorField(draft.option, field.path, value)),
                                    { label: '修改' + section.title + field.label }
                                );
                                setError('');
                            } catch (reason) {
                                setError(reason instanceof Error ? reason.message : '配置修改失败');
                            }
                        };
                        return (
                            <div key={field.path} data-property-path={field.path}>
                                <FieldRow label={field.label}>
                                    {field.path === 'borderType' ? (
                                        <BorderTypePicker value={String(value)} disabled={disabled} onSelect={commit} />
                                    ) : <ValueField
                                        definition={{
                                            ...field,
                                            label: section.title + ' · ' + field.label
                                        }}
                                        value={value}
                                        disabled={disabled}
                                        onValueCommit={commit}
                                    />}
                                </FieldRow>
                            </div>
                        );
                    })}
                </section>
            ))}
            {error && (
                <p role="alert" className="form-error">
                    {error}
                </p>
            )}
        </div>
    );
}
