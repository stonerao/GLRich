import { useState } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Select } from '@w3d/ui';

export interface CodeTemplate { id: string; label: string; code: string; disabled?: boolean }

export function CodeTemplates({ templates, text, revision, disabled, replace }: { templates: CodeTemplate[]; text: string; revision: string; disabled: boolean; replace: (code: string) => void }) {
    const [selected, setSelected] = useState(''), [confirming, setConfirming] = useState<{ template: CodeTemplate; text: string; revision: string } | null>(null), [error, setError] = useState('');
    const template = templates.find(item => item.id === selected);
    return <section className="blueprint-fields"><FieldRow label="快捷模板"><Select label="快捷模板" value={selected} options={templates.map(item => ({ value: item.id, label: item.label, disabled: item.disabled }))} disabled={disabled} placeholder="选择代码模板" onValueChange={setSelected} /></FieldRow>
        <Button size="sm" variant="secondary" disabled={disabled || !template || template.disabled} onClick={() => {
            if (!template) return;
            if (text.trim()) { setConfirming({ template, text, revision }); setError(''); }
            else replace(template.code);
        }}>使用模板</Button>
        <Dialog open={Boolean(confirming)} onOpenChange={open => { if (!open) setConfirming(null); }}><DialogContent title="替换当前代码" description="模板将替换当前代码草稿，更新配置并确认蓝图后生效。">
            {error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button variant="secondary" onClick={() => setConfirming(null)}>保留当前代码</Button><Button disabled={disabled} onClick={() => {
                if (!confirming) return;
                const current = templates.find(item => item.id === confirming.template.id);
                if (text !== confirming.text || revision !== confirming.revision || !current || current.disabled || current.code !== confirming.template.code) { setError('代码或模板目标已变化，请重新选择模板'); return; }
                replace(current.code); setConfirming(null);
            }}>确认替换代码</Button></div>
        </DialogContent></Dialog>
    </section>;
}
