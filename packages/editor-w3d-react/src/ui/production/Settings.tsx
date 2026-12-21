import { useState } from 'react';
import { Button, Dialog, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import type { W3DComponent, W3DProject, W3DSession } from '../../core/index.js';
import { changeDraft, prepareProductionDraft, type ProductionDraft } from './data.js';
import type { DraftFields } from './Fields.js';
import { ProcessGraph, ProcessMaterials, ProcessNodes, ProcessStages } from './Process.js';
import { ProcessCamera } from './Camera.js';

export function ProductionSettings({ component, project, session, onClose }: { component: W3DComponent; project: W3DProject; session: W3DSession; onClose(): void }) {
    const [baseline] = useState({ business: project.businessRuntime, component: component.config }), [draft, setDraft] = useState<ProductionDraft>(() => prepareProductionDraft(project, component.config)), [errors, setErrors] = useState<string[]>([]), [error, setError] = useState('');
    const fields: DraftFields = { draft, disabled: component.locked, change: (domain, path, value) => { setDraft(previous => changeDraft(previous, domain, path, value)); setError(''); }, invalid: (key, invalid) => setErrors(previous => invalid ? previous.includes(key) ? previous : [...previous, key] : previous.filter(value => value !== key)) };
    const save = () => {
        try {
            const current = session.getSnapshot().document, target = current.components.find(item => item.id === component.id);
            if (!target) throw new Error('生产组件已移除');
            if (target.config !== baseline.component || current.businessRuntime !== baseline.business) throw new Error('生产配置已被其他操作修改，请重新打开后编辑');
            session.execute({ type: 'update_production', id: component.id, config: draft.component, businessRuntime: draft.business }); onClose();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '生产配置保存失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="生产工艺配置" description="工艺、章节和物料保存到项目业务配置；保存后重建暂停的编辑预览，既有业务会话保留原快照。" className="w3dr-production-settings">
        {(errors.length > 0 || error) && <p role="alert" className="w3dr-error">{errors.length ? '坐标或索引必须是有效 JSON，请修正后保存' : error}</p>}
        <Tabs defaultValue="graph" className="w3dr-production-tabs"><TabsList aria-label="生产配置分类">{[['graph', '工艺连接'], ['stages', '章节讲解'], ['materials', '物料'], ['nodes', '模型节点'], ['camera', '镜头与发运']].map(([key, label]) => <TabsTrigger key={key} value={key}>{label}</TabsTrigger>)}</TabsList>
            <div className="w3dr-production-settings-body"><TabsContent forceMount value="graph"><ProcessGraph fields={fields} replace={update => setDraft(update)} /></TabsContent><TabsContent forceMount value="stages"><ProcessStages fields={fields} /></TabsContent><TabsContent forceMount value="materials"><ProcessMaterials fields={fields} /></TabsContent><TabsContent forceMount value="nodes"><ProcessNodes fields={fields} /></TabsContent><TabsContent forceMount value="camera"><ProcessCamera fields={fields} /></TabsContent></div>
        </Tabs><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={component.locked || errors.length > 0} onClick={save}>保存生产配置</Button></div>
    </DialogContent></Dialog>;
}
