import { useMemo } from 'react';
import { readDocument, record, type DataRecord } from '@w3d/screen-core';
import { isRouteParameterName } from '@w3d/screen-core/blueprint';
import { Button, CommitTextField, FieldRow, Select } from '@w3d/ui';
import type { ProjectPage } from '../../../../../api/projects';
import { ParameterValue } from '../parameters/Value';

function declaredParameters(page?: ProjectPage) {
    if (!page?.contentJson) return [];
    try {
        const parameters = readDocument(page.contentJson).editCanvasConfig.pageParams;
        return Array.isArray(parameters)
            ? parameters.map(record).map(item => ({ value: String(item.key ?? item.name ?? '').trim(), label: String(item.label ?? '') }))
            : Object.keys(record(parameters)).map(value => ({ value, label: '' }));
    } catch { return []; }
}

export function RouteParameterFields({ config, page, disabled, change, external = false }: {
    config: DataRecord; page?: ProjectPage; disabled: boolean; change: (patch: DataRecord) => void; external?: boolean;
}) {
    const params = (Array.isArray(config.params) ? config.params : []).map(record);
    const keys = new Set(params.map(item => String(item.key ?? '').trim()));
    const declared = useMemo(() => declaredParameters(page), [page]);
    const declarations = new Map(declared.filter(item => isRouteParameterName(item.value) && !keys.has(item.value))
        .map(item => [item.value, item.label && item.label !== item.value ? item.label + ' · ' + item.value : item.value]));
    const label = external ? 'URL参数' : '路由参数';
    const update = (index: number, patch: DataRecord) => change({ params: params.map((item, i) => i === index ? { ...item, ...patch } : item) });
    const add = (key = '') => change({ params: [...params, { key, value: '', sourceType: 'static', sourceValue: '' }] });
    return <details className="blueprint-route-parameters">
        <summary>{label}{params.length ? ' · ' + params.length : ''}</summary>
        <section className="blueprint-fields">
            {!!declarations.size && <FieldRow label="目标页面参数"><Select label="目标页面参数" placeholder="选择要传递的参数"
                value="" options={[...declarations].map(([value, label]) => ({ value, label }))} disabled={disabled} onValueChange={add} /></FieldRow>}
            {params.map((item, index) => {
                const type = String(item.sourceType || 'static');
                const fixed = item.value === null && !external ? null : item.value ?? '';
                return <section className="blueprint-fields blueprint-rule" key={index}>
                    <FieldRow label={'参数名 ' + (index + 1)}><CommitTextField label={label + '名 ' + (index + 1)} value={item.key}
                        disabled={disabled} onValueCommit={key => update(index, { key: external ? key : key.trim() })} /></FieldRow>
                    <ParameterValue config={{ ...item, sourceType: type, sourceValue: type === 'static' ? fixed : item.sourceValue ?? '' }}
                        prefix={label + ' ' + (index + 1)} defaultType="static" defaultValue="" multiple={false} transforms={false}
                        disabled={disabled} change={patch => {
                            const nextType = String(patch.sourceType ?? type);
                            const value = patch.sourceValue === null && !external ? null : patch.sourceValue ?? '';
                            update(index, { ...patch, sourceType: nextType, sourceValue: nextType === 'static' ? '' : value, value: nextType === 'static' ? value : '' });
                        }} />
                    <Button size="sm" variant="ghost" disabled={disabled} onClick={() => change({ params: params.filter((_, i) => i !== index) })}>移除{label} {index + 1}</Button>
                </section>;
            })}
            <Button size="sm" variant="secondary" disabled={disabled} onClick={() => add()}>{external ? '添加URL参数' : '添加自定义参数'}</Button>
        </section>
    </details>;
}
