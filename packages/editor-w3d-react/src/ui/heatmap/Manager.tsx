import { useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { asRecord, type Config, type W3DSession } from '../../core/index.js';
import { generateHeatDimension, heatmapPatch, importHeatPoints, prepareHeatmap, type HeatDraft } from './data.js';
import { HeatPoints } from './Points.js';
import { HeatMapping } from './Mapping.js';

export type HeatmapTab = 'data' | 'colors' | 'thresholds';
export function HeatmapManager({ componentId, tab, session, onClose }: { componentId: string; tab: HeatmapTab; session: W3DSession; onClose(): void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), component = snapshot.document.components.find(item => item.id === componentId);
    const baseline = useRef(component?.config || {}), [initial] = useState(() => { try { return { draft: prepareHeatmap(baseline.current), error: '' }; } catch (reason) { return { draft: { data: [], colors: [], thresholds: [] } as HeatDraft, error: reason instanceof Error ? reason.message : '热力图数据无效' }; } });
    const [draft, setDraft] = useState(initial.draft), [error, setError] = useState(initial.error), [message, setMessage] = useState(''), disabled = !component || component.locked || Boolean(initial.error), config = component?.config || {};
    const save = () => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === componentId);
            if (!current) throw new Error('热力图组件已移除');
            if (['data', 'colors', 'thresholds'].some(key => current.config[key] !== baseline.current[key])) throw new Error('热力图数据或映射已被其他操作修改，请关闭后重新打开，避免覆盖新数据');
            session.execute({ type: 'update_component', id: componentId, config: heatmapPatch(draft, current.config) }); onClose();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存热力图失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="编辑热力图数据与映射" description="热力点、颜色梯度和阈值均保留在草稿中，保存后一次应用，可一次撤销。" className="w3dr-heat-manager">
        {error && <p role="alert" className="w3dr-error">{error}</p>}{message && <p role="status">{message}</p>}<Tabs defaultValue={tab} className="w3dr-heat-tabs"><TabsList aria-label="热力图数据分类"><TabsTrigger value="data">热力点（{draft.data.length}）</TabsTrigger><TabsTrigger value="colors">颜色梯度（{draft.colors.length}）</TabsTrigger><TabsTrigger value="thresholds">阈值映射（{draft.thresholds.length}）</TabsTrigger></TabsList><div className="w3dr-heat-manager-body">
            <TabsContent value="data"><HeatPoints rows={draft.data} config={config} disabled={disabled} onChange={data => setDraft(previous => ({ ...previous, data }))} onImport={append => {
                const ui = asRecord(snapshot.document.ui), points = Array.isArray(ui.buildingPoints) ? ui.buildingPoints as Config[] : [];
                if (!points.length) { setError('点位管理中暂无可导入数据'); return; }
                const imported = importHeatPoints(points, append ? draft.data.map(row => row.value) : []); setDraft(previous => ({ ...previous, data: append ? [...previous.data, ...imported] : imported })); setError(''); setMessage('已' + (append ? '追加' : '') + '导入 ' + imported.length + ' 个点位，保存后应用');
            }} onGenerate={field => { setDraft(previous => ({ ...previous, data: generateHeatDimension(previous.data, field, config) })); setMessage('已按数值生成' + (field === 'size' ? '尺寸' : '高度') + '，保存后应用'); setError(''); }} /></TabsContent>
            <TabsContent value="colors"><HeatMapping rows={draft.colors} gradient disabled={disabled} onChange={colors => setDraft(previous => ({ ...previous, colors }))} /></TabsContent><TabsContent value="thresholds"><HeatMapping rows={draft.thresholds} gradient={false} disabled={disabled} onChange={thresholds => setDraft(previous => ({ ...previous, thresholds }))} /></TabsContent>
        </div></Tabs><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={disabled} onClick={save}>保存热力图</Button></div>
    </DialogContent></Dialog>;
}
