import { useEffect, useState } from 'react';
import { record, writePath, type DataRecord } from '@w3d/screen-core';
import { Button, CommitTextField, FieldRow, Textarea } from '@w3d/ui';
import { ChartSection, type EditOption } from '../../../charts/Fields';
import type { DrillDownConfig } from '../core/types';
import { validateChildMaps } from '../drill';

export function MapDrillRules({ option, edit, pending }: { option: DataRecord; edit: EditOption; pending: (dirty: boolean) => void }) {
    const config = record(record(option.svgMap3D).drillDown);
    const saved = JSON.stringify(config.children ?? [], null, 2);
    const [draft, setDraft] = useState<{ base: string; text: string } | null>(null), [error, setError] = useState('');
    const dirty = draft !== null && draft.text !== saved;
    useEffect(() => pending(dirty), [dirty, pending]);
    const apply = () => {
        if (!draft) return;
        try {
            if (draft.base !== saved) throw Error('子地图规则已变化，请重新读取后编辑');
            const children: unknown = JSON.parse(draft.text);
            validateChildMaps({ ...config, children } as DrillDownConfig);
            edit(value => writePath(value, ['svgMap3D', 'drillDown', 'children'], children));
            setDraft(null); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '子地图规则无效'); }
    };
    return <ChartSection title="自定义子地图">
        <FieldRow label="区域业务键"><CommitTextField label="区域业务键字段" value={String(config.regionKey || '')} placeholder="如 buildingId" onValueCommit={field => edit(value => writePath(value, ['svgMap3D', 'drillDown', 'regionKey'], field.trim()))} /></FieldRow>
        <p className="muted">parent 填父地图标识，自定义起始地图填 root。key 填区域业务键的值，map 填子地图标识。本地地图可直接使用行政编码。</p>
        <Textarea aria-label="子地图规则 JSON" className="svg3d-source" spellCheck={false} value={draft?.text ?? saved} onChange={event => { setDraft({ base: draft?.base ?? saved, text: event.target.value }); setError(''); }} />
        <details><summary>查看规则示例</summary><pre>{JSON.stringify([{ parent: 'root', key: 'A', map: 'building-A', source: './maps/building-A.geojson' }], null, 2)}</pre><p className="muted">source 可填 GeoJSON 对象、SVG 文本或地图资源地址。继续下钻时，下一条规则的 parent 填 building-A。</p></details>
        <div className="svg3d-actions"><Button size="sm" disabled={!dirty} onClick={apply}>应用子地图规则</Button><Button size="sm" disabled={!draft} onClick={() => { setDraft(null); setError(''); }}>放弃规则输入</Button></div>
        {error && <p role="alert" className="form-error">{error}</p>}
    </ChartSection>;
}
