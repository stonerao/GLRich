import { useState } from 'react';
import { Button } from '@w3d/ui';
import { flattenBimProperties } from '@w3d/model';
import type { W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { BimModelState } from '../../runtime/bim.js';
import { BimImport } from './Import.js';
import { useBimState } from './state.js';

export function BimQuery({ runtime, session }: { runtime: W3DRuntime | null; session?: W3DSession }) {
    const state = useBimState(runtime), selection = state.selection, model = state.models.find(item => item.key === selection?.key), [importing, setImporting] = useState<BimModelState | null>(null);
    if (!runtime || (!state.querying && !state.models.some(item => item.elementCount) && !importing)) return null;
    const element = selection?.element, meta = selection && element ? runtime.getBim().getElementMeta(selection.key, element.elementId) : null;
    return <><aside className="w3dr-bim-query" aria-label="BIM 画布查询">{state.querying ? <><div className="w3dr-device-actions"><strong>{selection?.name || 'BIM 查询'}</strong><Button size="sm" onClick={() => runtime.getBim().stopQuery()}>结束 BIM 查询</Button></div><p role="status">{selection ? `${selection.meshName || selection.nodePath} → ${element ? `${element.name}（${element.elementId}）` : '未匹配 BIM 构件'}` : '点击模型，查询 Mesh 对应的 BIM 构件。'}</p>
        {meta && <p style={{ color: meta.color }}>{meta.label}{meta.unavailableRules.length ? ' · 部分告警未就绪' : ''}</p>}
        {element && <details><summary>构件属性</summary><dl>{flattenBimProperties(element.properties).map(row => <div key={row.key}><dt>{row.key}</dt><dd>{row.value}</dd></div>)}</dl></details>}
        {session && model && <Button size="sm" onClick={() => setImporting(model)}>导入当前模型映射</Button>}
    </> : <Button size="sm" onClick={() => runtime.getBim().startQuery()}>查询 BIM</Button>}</aside>
        {importing && session && <BimImport key={importing.key} target={importing.target} modelKey={importing.key} modelName={importing.name} session={session} runtime={runtime} onClose={() => setImporting(null)} />}
    </>;
}
