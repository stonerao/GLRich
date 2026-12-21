import { Button, Dialog, DialogContent, FieldRow } from '@w3d/ui';
import { asRecord, mergeConfig, type Config, type W3DComponent, type W3DProject } from '../../core/index.js';
import { PropertyField } from '../properties/Field.js';
import { effectFields, effectMeta, type EffectType } from './data.js';

export interface EffectDraft { type: EffectType; baseline: Config; patch: Config; fromOrder: boolean }
export function EffectEditor({ draft, resolved, component, project, disabled, error, onChange, onClose, onSave }: { draft: EffectDraft; resolved: Config; component: W3DComponent; project: W3DProject; disabled: boolean; error: string; onChange(draft: EffectDraft): void; onClose(): void; onSave(): void }) {
    const preview = { ...component, config: mergeConfig(resolved, { [draft.type]: draft.patch }) };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title={'编辑 ' + effectMeta[draft.type].label} description={effectMeta[draft.type].description + (draft.fromOrder ? '。保存参数后返回链路草稿，保存链路时统一应用。' : '。保存时一次应用参数，可撤销。')} className="w3dr-post-effect-dialog">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-post-dialog-body w3dr-post-effect-fields">{effectFields(draft.type).map(field => <FieldRow key={field.key} label={field.label || field.key} hint={field.description}>
            <PropertyField field={field} component={preview} project={project} runtime={null} disabled={disabled} openAsset={() => {}} commit={patch => { onChange({ ...draft, patch: mergeConfig(draft.patch, asRecord(patch[draft.type])) }); return true; }} />
        </FieldRow>)}</div><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={disabled} onClick={onSave}>{draft.fromOrder ? '保存到链路草稿' : '保存效果参数'}</Button></div>
    </DialogContent></Dialog>;
}
