import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import { validateBimBinding } from '@w3d/model';
import { asRecord, bimBindingForTarget, previewBimMerge, storedBimBinding, type BimBinding, type BimMergeMode, type BimTarget, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { useBimState } from './state.js';

const modes = [{ value: 'replace', label: '整体替换' }, { value: 'merge-element-id', label: '按构件 ID 合并' }, { value: 'merge-locator', label: '按 Mesh / 节点路径合并' }];
const filters = [{ value: 'all', label: '全部差异' }, { value: 'changed', label: '仅看变更项' }, { value: 'added', label: '仅看新增' }, { value: 'updated', label: '仅看更新' }, { value: 'removed', label: '仅看移除' }, { value: 'unchanged', label: '仅看不变' }];
const actions: Record<string, string> = { added: '新增', updated: '更新', unchanged: '不变', removed: '移除' };
const governanceManifest = (session: W3DSession) => asRecord(asRecord(session.getSnapshot().document.ui).largeSceneGovernance).manifest;
export function BimImport({ target, modelKey, modelName, session, runtime, onClose, onImported }: { target: BimTarget; modelKey: string; modelName: string; session: W3DSession; runtime: W3DRuntime | null; onClose(): void; onImported?(binding: BimBinding): void }) {
    const document = useSyncExternalStore(session.subscribe, session.getSnapshot).document, state = useBimState(runtime), model = state.models.find(item => item.key === modelKey), meshNames = model?.meshNames || [];
    const readBaseline = () => { const manifest = governanceManifest(session), effective = asRecord(asRecord((runtime?.getManifestSource().project() || session.getSnapshot().document).ui).largeSceneGovernance).manifest; return { manifest, effective: asRecord(effective), binding: bimBindingForTarget(session.getSnapshot().document, target, effective) }; };
    const [baseline, setBaseline] = useState(readBaseline), [preview, setPreview] = useState<BimBinding | null>(null), [fileName, setFileName] = useState(''), [json, setJson] = useState(''), [mode, setMode] = useState<BimMergeMode>('replace'), [filter, setFilter] = useState('all'), [error, setError] = useState(''), [loading, setLoading] = useState(false);
    const input = useRef<HTMLInputElement>(null), operation = useRef(0), mounted = useRef(false);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; operation.current++; }; }, []);
    const locked = target.source === 'component' && document.components.find(item => item.id === target.id)?.locked === true;
    const report = preview ? validateBimBinding(preview, meshNames) : null, merged = preview ? previewBimMerge(baseline.binding, preview, mode) : null;
    const details = (merged?.details || []).filter(row => filter === 'all' || (filter === 'changed' ? ['added', 'updated', 'removed'].includes(row.action) : row.action === filter)), diff = details.slice(0, 20);
    const parse = (text: string, name: string) => { setJson(text); try { setPreview(storedBimBinding(JSON.parse(text))); setFileName(name); setError(''); } catch (reason) { setPreview(null); setError(reason instanceof Error ? reason.message : 'BIM 属性文件解析失败'); } };
    const readFile = async (file: File) => {
        const token = ++operation.current; setLoading(true); setError('');
        try { const text = await file.text(); if (mounted.current && token === operation.current) parse(text, file.name); }
        catch (reason) { if (mounted.current && token === operation.current) setError(reason instanceof Error ? reason.message : '文件读取失败'); }
        finally { if (mounted.current && token === operation.current) setLoading(false); }
    };
    const edit = (index: number, key: string, value: unknown) => { if (preview) setPreview(storedBimBinding({ ...preview, elements: preview.elements.map((element, item) => item === index ? { ...element, [key]: value } : element) })); };
    const confirm = () => {
        if (!preview || report?.hasErrors || loading) return;
        try {
            session.execute({ type: 'import_bim_binding', target, binding: { ...preview, sourceName: fileName || preview.sourceName }, mode, ...(target.source === 'component' ? { expectedBinding: baseline.binding } : { expectedManifest: baseline.manifest, sourceManifest: baseline.effective }) });
            const binding = storedBimBinding(bimBindingForTarget(session.getSnapshot().document, target)); onImported?.(binding); onClose();
        } catch (reason) { setError(reason instanceof Error ? reason.message : 'BIM 导入失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="导入 BIM 属性映射" description="选择 JSON 文件，核对构件与 Mesh 对应关系后导入。" className="w3dr-bim-import">
        <div className="w3dr-bim-import-body"><dl className="w3dr-bim-summary"><div><dt>目标模型</dt><dd>{modelName}</dd></div><div><dt>模型 Mesh 数</dt><dd>{meshNames.length}</dd></div><div><dt>当前文件</dt><dd>{fileName || '未选择'}</dd></div></dl>
            {error && <p role="alert" className="w3dr-error">{error}</p>}{locked && <p role="status" className="w3dr-property-message">模型已锁定，解锁后可导入。</p>}
            <div className="w3dr-device-actions"><Button size="sm" disabled={locked || loading} onClick={() => input.current?.click()}>选择 JSON 文件</Button><input ref={input} aria-label="BIM JSON 文件" type="file" accept="application/json,.json" hidden disabled={locked} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void readFile(file); }} /><Button size="sm" disabled={locked} onClick={() => { try { setBaseline(readBaseline()); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '目标已移除'); } }}>重新载入当前映射</Button></div>
            <FieldRow label="导入策略"><Select label="导入策略" aria-label="导入策略" value={mode} options={modes} disabled={locked} onValueChange={value => setMode(value as BimMergeMode)} /></FieldRow>
            <details><summary>粘贴 BIM JSON</summary><Textarea aria-label="BIM JSON 草稿" rows={5} disabled={locked || loading} value={json} onChange={event => setJson(event.target.value)} /><Button size="sm" disabled={locked || loading} onClick={() => parse(json, '')}>解析 JSON 草稿</Button></details>
            {preview && report && <><h3>解析预览</h3><dl className="w3dr-bim-summary">{[['当前模型构件', storedBimBinding(baseline.binding).elements.length], ['构件数', report.stats.elementCount], ['引用 Mesh 数', report.stats.meshRefCount], ['重复构件 ID', report.duplicateElementIds.length], ['未命中 Mesh', report.missingMeshRefs.length]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                {merged && <><h3>导入结果预估</h3><dl className="w3dr-bim-summary">{[['导入后构件数', merged.summary.afterCount], ['新增构件', merged.summary.addedCount], ['更新构件', merged.summary.updatedCount], ['保留原构件', merged.summary.keptCount], ['替换移除', merged.summary.removedCount]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></>}
                <FieldRow label="差异明细"><Select label="差异筛选" aria-label="差异筛选" value={filter} options={filters} onValueChange={setFilter} /></FieldRow><ul className="w3dr-bim-diffs">{diff.map((row, index) => <li key={index}>{actions[row.action] || row.action} · {row.name || '未命名构件'} · {row.targetElementId || row.elementId} · {row.changedFields.join('、') || '无字段变化'}</li>)}</ul>{details.length > diff.length && <p className="w3dr-property-message">仅展示前 {diff.length} 条，共 {details.length} 条。</p>}
                <div aria-label="BIM 校验结果">{report.duplicateElementIds.map(id => <p role="alert" className="w3dr-error" key={id}>重复构件 ID：{id}</p>)}{report.duplicateMeshRefs.map(item => <p className="w3dr-property-message" key={item.meshName}>Mesh 被多个构件引用：{item.meshName} → {item.elementIds.join(', ')}</p>)}{report.missingMeshRefs.map(item => <p className="w3dr-property-message" key={item.meshName}>模型中未找到 Mesh：{item.meshName} → {item.elementIds.join(', ')}</p>)}{report.elementsWithoutLocator.map(id => <p className="w3dr-property-message" key={id}>构件缺少定位信息：{id}</p>)}</div>
                <h3>前 12 个构件预览</h3><div className="w3dr-bim-elements">{preview.elements.slice(0, 12).map((element, index) => <fieldset key={index} disabled={locked}><legend>构件 {index + 1}</legend><FieldRow label="构件 ID"><Input aria-label={`构件 ${index + 1} ID`} value={element.elementId} onChange={event => edit(index, 'elementId', event.target.value)} /></FieldRow><FieldRow label="构件名称"><Input aria-label={`构件 ${index + 1} 名称`} value={element.name} onChange={event => edit(index, 'name', event.target.value)} /></FieldRow><FieldRow label="Mesh"><Input aria-label={`构件 ${index + 1} Mesh`} value={element.meshNames.join(', ')} onChange={event => edit(index, 'meshNames', event.target.value.split(',').map(value => value.trim()).filter(Boolean))} /></FieldRow><FieldRow label="节点路径"><Input aria-label={`构件 ${index + 1} 路径`} value={element.nodePath} onChange={event => edit(index, 'nodePath', event.target.value)} /></FieldRow></fieldset>)}</div>
            </>}
        </div><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button disabled={!preview || report?.hasErrors || locked || loading} onClick={confirm}>{report?.hasWarnings ? '忽略警告并导入' : '确认导入'}</Button></div>
    </DialogContent></Dialog>;
}
