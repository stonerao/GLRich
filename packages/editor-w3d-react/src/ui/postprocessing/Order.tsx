import { Button, Checkbox, Dialog, DialogContent, IconButton } from '@w3d/ui';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { effectMeta, moveEffect, type EffectType, type PipelineDraft } from './data.js';

export function PipelineOrder({ draft, disabled, error, onChange, onEdit, onClose, onSave }: { draft: PipelineDraft; disabled: boolean; error: string; onChange(draft: PipelineDraft): void; onEdit(type: EffectType): void; onClose(): void; onSave(): void }) {
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="调整后期链路" description="调整效果顺序和开关。此处编辑的参数保留在草稿，保存链路时一次应用。" className="w3dr-post-order">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-post-dialog-body"><div className="w3dr-post-anchor"><strong>RenderPass</strong><span>固定首位 · 场景基础渲染</span></div>
            <ol className="w3dr-post-order-list">{draft.order.map((type, index) => <li key={type} className="w3dr-post-order-row" data-effect={type}>
                <span className="w3dr-post-index">{index + 2}</span><div className="w3dr-post-effect-info"><strong>{effectMeta[type].label}</strong><p>{effectMeta[type].description}</p>{Object.keys(draft.params[type] || {}).length > 0 && <small>参数有草稿修改</small>}</div>
                <Checkbox aria-label={'链路启用 ' + effectMeta[type].label} checked={draft.enabled[type]} disabled={disabled} onCheckedChange={enabled => onChange({ ...draft, enabled: { ...draft.enabled, [type]: enabled === true } })} />
                <div className="w3dr-post-order-actions"><IconButton label={effectMeta[type].label + ' 上移'} disabled={disabled || index === 0} onClick={() => onChange({ ...draft, order: moveEffect(draft.order, index, -1) })}><ArrowUp size={16} /></IconButton><IconButton label={effectMeta[type].label + ' 下移'} disabled={disabled || index === draft.order.length - 1} onClick={() => onChange({ ...draft, order: moveEffect(draft.order, index, 1) })}><ArrowDown size={16} /></IconButton><Button size="sm" disabled={disabled} onClick={() => onEdit(type)}>编辑 {effectMeta[type].label}</Button></div>
            </li>)}</ol><div className="w3dr-post-anchor"><strong>OutputPass</strong><span>固定末位 · 最终输出</span></div></div>
        <div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={disabled} onClick={onSave}>保存链路</Button></div>
    </DialogContent></Dialog>;
}
