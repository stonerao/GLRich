import { useEffect, useState } from 'react';
import { Button, FieldRow, Select } from '@w3d/ui';
import { flattenBimProperties } from '@w3d/model';
import { readBimBinding, resolveBimIdentity, type W3DComponent, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { BimImport } from '../../bim/Import.js';
import { useBimState } from '../../bim/state.js';

export function ModelBim({ component, session, runtime }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null }) {
    const state = useBimState(runtime), model = state.models.find(item => item.source === 'component' && item.id === component.id), binding = readBimBinding(component.config.bimBinding), [mesh, setMesh] = useState(''), [importing, setImporting] = useState(false), [notice, setNotice] = useState('');
    const names = model?.meshNames.join('\0') || '';
    useEffect(() => { setMesh(current => names.split('\0').includes(current) ? current : ''); }, [component.id, names]);
    useEffect(() => { if (state.selection?.key === model?.key) setMesh(state.selection?.meshName || ''); }, [state.selection, model?.key]);
    const selected = mesh ? resolveBimIdentity(binding, { meshName: mesh, nodePath: '' }) : null;
    const sync = () => { if (model && runtime) { session.select(component.id); runtime.getBim().select(model.key, { meshName: mesh, nodePath: '' }); setNotice('已同步当前 Mesh 到 BIM 查询面板'); } };
    if (!model) return <p className="w3dr-property-message">模型未加载，无法查看 BIM 映射。</p>;
    return <section aria-label="模型 BIM 映射"><dl className="w3dr-bim-summary"><div><dt>映射来源</dt><dd>{binding.sourceName || '未导入'}</dd></div><div><dt>构件数量</dt><dd>{binding.elements.length}</dd></div></dl>
        <FieldRow label="Mesh"><Select label="BIM Mesh" aria-label="BIM Mesh" value={mesh ? 'mesh:' + mesh : 'none'} options={[{ value: 'none', label: '-- 请选择 --' }, ...model.meshNames.map(name => ({ value: 'mesh:' + name, label: name }))]} onValueChange={value => setMesh(value === 'none' ? '' : value.slice(5))} /></FieldRow>
        <div className="w3dr-device-actions"><Button size="sm" disabled={component.locked} onClick={() => setImporting(true)}>导入映射</Button><Button size="sm" onClick={() => { session.select(component.id); runtime?.getBim().select(model.key, { meshName: mesh, nodePath: '' }); runtime?.getBim().startQuery(); setNotice('已开启 BIM 画布点选查询'); }}>画布点选</Button><Button size="sm" disabled={!mesh} onClick={sync}>同步当前 Mesh</Button></div>
        {notice && <p role="status" className="w3dr-property-message">{notice}</p>}{mesh && <p className="w3dr-property-message">当前 Mesh 构件：{selected ? `${selected.name}（${selected.elementId}）` : '未匹配'}</p>}
        {state.selection?.key === model.key && state.selection.element && <details><summary>已同步构件属性 · {state.selection.element.name}</summary><dl className="w3dr-bim-properties">{flattenBimProperties(state.selection.element.properties).map(row => <div key={row.key}><dt>{row.key}</dt><dd>{row.value}</dd></div>)}</dl></details>}
        {binding.elements.length ? <ul className="w3dr-bim-mapping">{binding.elements.slice(0, 10).map(element => <li key={element.elementId}><strong>{element.elementId}</strong><span>{element.name}</span><small>{element.meshNames.join(', ') || element.nodePath || '-'}</small></li>)}</ul> : <p className="w3dr-property-message">当前模型还没有导入 BIM 映射。</p>}
        {importing && <BimImport target={model.target} modelKey={model.key} modelName={component.name} session={session} runtime={runtime} onClose={() => setImporting(false)} onImported={value => setNotice(`已导入 BIM 属性映射，共 ${value.elements.length} 个构件`)} />}
    </section>;
}
