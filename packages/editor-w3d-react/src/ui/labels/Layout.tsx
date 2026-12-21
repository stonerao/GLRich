import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Input, NumericField, Select, Textarea } from '@w3d/ui';
import { asRecord, fieldPatch, readPath, type Config, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { contentPatch, labelPresets, layoutDraft, validateLabels } from './data.js';

interface LabelInstance { getLayoutState(): Config; on(event: string, listener: () => void): void; off(event: string, listener: () => void): void }
const presets = [{ value: 'keep', label: '保留当前设置' }, { value: 'operations', label: '运行卡片 · 180×30 / 208×96' }, { value: 'productionName', label: '生产名称 · 148×30' }, { value: 'productionStep', label: '生产步骤 · 264×164' }, { value: 'business', label: '工序卡片 · 世界尺寸' }, { value: 'checkpoint', label: '检查点 · 世界尺寸' }];
export function LabelLayout({ componentId, session, runtime, onClose }: { componentId: string; session: W3DSession; runtime: W3DRuntime | null; onClose(): void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), component = snapshot.document.components.find(item => item.id === componentId);
    const baseline = useRef(component?.config || {}), [draft, setDraft] = useState(() => layoutDraft(component?.config || {})), [texts, setTexts] = useState<Record<string, string>>({}), [row, setRow] = useState('');
    const [preset, setPreset] = useState('keep'), [error, setError] = useState(''), [message, setMessage] = useState(''), [status, setStatus] = useState<Config>({});
    const disabled = !component || component.locked, labels = Array.isArray(baseline.current.labels) ? baseline.current.labels as Config[] : [], chosen = row === '' ? null : labels[Number(row)];
    useEffect(() => {
        let active = true, instance: LabelInstance | undefined;
        const refresh = () => { if (active && instance) setStatus(instance.getLayoutState()); };
        void runtime?.ready.then(() => {
            if (!active || !component) return;
            instance = runtime.getScene()?.componentManager.get(component.name) as unknown as LabelInstance | undefined;
            refresh(); for (const event of ['layoutChanged', 'fontsReady', 'labelError']) instance?.on(event, refresh);
        }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : '标签组件尚未就绪'); });
        return () => { active = false; for (const event of ['layoutChanged', 'fontsReady', 'labelError']) instance?.off(event, refresh); };
    }, [runtime, component?.name]);
    const set = (path: string, value: unknown) => setDraft(previous => { const patch = fieldPatch(path, value), root = path.split('.')[0]; return { ...previous, ...patch, ...(path.includes('.') ? { [root]: { ...asRecord(previous[root]), ...asRecord(patch[root]) } } : {}) }; });
    const select = (label: string, path: string, options: { value: string; label: string }[]) => <FieldRow label={label}><Select label={label} value={String(readPath(draft, path))} disabled={disabled} options={options} onValueChange={next => set(path, next)} /></FieldRow>;
    const number = (label: string, path: string, min: number, max?: number, nullable = false) => <FieldRow label={label}><NumericField aria-label={label} value={readPath(draft, path) as number | null} min={min} max={max} nullable={nullable} step={1} placeholder={nullable ? '模板默认' : undefined} disabled={disabled} onValueCommit={next => set(path, next)} /></FieldRow>;
    const save = () => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === componentId);
            if (!current) throw new Error('标签组件已移除');
            const keys = ['globalConfig', 'layout', 'aggregation', 'contextKey', ...(Object.keys(texts).length ? ['labels'] : [])];
            if (keys.some(key => current.config[key] !== baseline.current[key])) throw new Error('标签布局或内容已被其他操作修改，请关闭后重新打开，避免覆盖新数据');
            const patch = { ...draft, ...(Object.keys(texts).length ? { labels: contentPatch(labels, texts) } : {}) };
            validateLabels(current.config, patch); session.execute({ type: 'update_component', id: componentId, config: patch });
            baseline.current = session.getSnapshot().document.components.find(item => item.id === componentId)?.config || {};
            setTexts({}); setError(''); setMessage('已保存并应用，可一次撤销');
        } catch (reason) { setMessage(''); setError(reason instanceof Error ? reason.message : '应用标签布局失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="标签布局与卡片" description="运行与生产卡片使用 CSS 像素；工序卡片支持世界尺寸和深度遮挡。区域展开最多 6 项，选中标签优先。" className="w3dr-label-layout">
        <p role="status" className="w3dr-property-message">字体：{String(status.fonts || '等待组件')} · 可见 {Array.isArray(status.visibleIds) ? status.visibleIds.length : 0} 项 · 聚合 {Number(status.clusters || 0)} 组</p>
        {error && <p role="alert" className="w3dr-error">{error}</p>}{message && <p role="status">{message}</p>}<div className="w3dr-label-manager-body"><div className="w3dr-label-grid">
            <FieldRow label="应用模板预设"><Select label="应用模板预设" value={preset} options={presets} disabled={disabled} onValueChange={next => { setPreset(next); if (labelPresets[next]) setDraft(previous => ({ ...previous, globalConfig: { ...asRecord(previous.globalConfig), ...labelPresets[next], pixelWidth: null, pixelHeight: null } })); }} /></FieldRow>
            {select('尺寸模式', 'globalConfig.sizeMode', [{ value: 'world', label: '世界尺寸' }, { value: 'screen', label: 'CSS 像素' }])}{number('像素宽度', 'globalConfig.pixelWidth', 1, undefined, true)}{number('像素高度', 'globalConfig.pixelHeight', 1, undefined, true)}
            {select('屏幕布局', 'layout.mode', [{ value: 'none', label: '不避让' }, { value: 'avoid', label: '优先级避让' }, { value: 'operations', label: '运行分类避让' }])}{asRecord(draft.layout).mode === 'operations' && select('聚焦类别', 'layout.category', ['all', 'person', 'vehicle', 'device', 'inspection'].map(value => ({ value, label: value })))}
            {number('标签间距', 'layout.gap', 0)}{number('最大位移', 'layout.maxOffset', 0)}<FieldRow label="按区域聚合"><Checkbox aria-label="按区域聚合" checked={asRecord(draft.aggregation).enabled === true} disabled={disabled} onCheckedChange={next => set('aggregation.enabled', next === true)} /></FieldRow>
            {asRecord(draft.aggregation).enabled === true && <><FieldRow label="区域字段"><Input aria-label="区域字段" value={String(asRecord(draft.aggregation).key)} disabled={disabled} onChange={event => set('aggregation.key', event.target.value)} /></FieldRow>{number('最多展开', 'aggregation.maxExpanded', 1, 6)}</>}
            <FieldRow label="工序或视图标识"><Input aria-label="工序或视图标识" value={String(draft.contextKey)} disabled={disabled} placeholder="切换后复位选择与聚合" onChange={event => set('contextKey', event.target.value)} /></FieldRow>
        </div><FieldRow label="业务内容标签"><Select label="业务内容标签" value={row} placeholder="请选择标签" disabled={disabled} options={labels.map((item, index) => ({ value: String(index), label: String(item.label) + ' (' + String(item.id) + ')' }))} onValueChange={setRow} /></FieldRow>
            {chosen && <FieldRow label="卡片内容 JSON" hint="content.entity 保存业务对象；工序卡可提供 metric/effect；生产步骤使用 step。"><Textarea aria-label="卡片内容 JSON" rows={9} spellCheck={false} disabled={disabled} value={texts[row] ?? JSON.stringify(chosen.content || {}, null, 2)} onChange={event => setTexts(previous => ({ ...previous, [row]: event.target.value }))} /></FieldRow>}
        </div><div className="w3dr-dialog-actions"><Button onClick={onClose}>关闭</Button><Button disabled={disabled} onClick={() => {
            try { session.execute({ type: 'update_component', id: componentId, config: { selectedId: '', expandedArea: '' } }); setError(''); setMessage('已复位聚合和选择'); }
            catch (reason) { setError(reason instanceof Error ? reason.message : '复位失败'); }
        }}>复位聚合和选择</Button><Button variant="primary" disabled={disabled} onClick={save}>保存并应用</Button></div>
    </DialogContent></Dialog>;
}
