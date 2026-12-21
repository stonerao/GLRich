import { useEffect, useMemo, useState } from 'react';
import { Button, Textarea } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartSection, type EditOption } from '../../../charts/Fields';
import { parseMapContent } from '../core/parsers';
import { applySdkPreset } from '../sdkPreset';
import { validateSvgConfig } from '../model';

export function MapJson({ option, edit, pending }: { option: DataRecord; edit: EditOption; pending: (value: boolean) => void }) {
    const serialized = useMemo(() => JSON.stringify(option, null, 2), [option]);
    const [draft, setDraft] = useState<{ base: string; text: string } | null>(null);
    const [error, setError] = useState('');
    const dirty = draft !== null && draft.text !== serialized;
    useEffect(() => pending(dirty), [dirty, pending]);

    const reset = () => { setDraft(null); setError(''); };
    const apply = () => {
        if (!draft) return;
        try {
            if (draft.base !== serialized) throw Error('基础配置已变化，请重新读取后再应用');
            const parsed: unknown = JSON.parse(draft.text);
            if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw Error('完整配置必须是对象');
            const imported = parsed as DataRecord;
            let result = imported;
            if (imported.type === 'Feature' || imported.type === 'FeatureCollection') {
                if (!parseMapContent(draft.text)?.series.some(region => !region.isBorder)) throw Error('GeoJSON 中没有有效地图区域');
                result = structuredClone(option);
                result.svgMap3D = { ...record(result.svgMap3D), svgSource: draft.text, svgName: '自定义地图', mapCode: '' };
            } else if ('mapConfig' in imported && !('svgMap3D' in imported)) {
                if (!imported.mapConfig || typeof imported.mapConfig !== 'object' || Array.isArray(imported.mapConfig)) throw Error('mapConfig 必须是对象');
                result = structuredClone(option);
                applySdkPreset(result, imported);
            }
            validateSvgConfig(result);
            edit(next => {
                for (const key of Object.keys(next)) delete next[key];
                Object.assign(next, result);
            });
            reset();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '配置解析失败'); }
    };
    return <ChartSection title="完整配置 JSON">
        <p className="muted">可粘贴 GeoJSON、完整二维组件配置，或包含 mapConfig 的 SDK 配置。</p>
        <Textarea aria-label="SVG 三维地图完整配置 JSON" className="svg3d-source" spellCheck={false} value={draft?.text ?? serialized} onChange={event => {
            setDraft({ base: draft?.base ?? serialized, text: event.target.value });
            setError('');
        }} />
        <div className="svg3d-actions">
            <Button size="sm" disabled={!dirty} onClick={apply}>校验并应用 JSON</Button>
            <Button size="sm" onClick={reset}>重新读取 / 放弃输入</Button>
        </div>
        {dirty && <p className="muted">JSON 输入尚未应用，确认前需要应用或放弃。</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
    </ChartSection>;
}
