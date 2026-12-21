import { useRef, useState } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { basicRowRule, type BasicRowRule, type BasicRowRuleKind } from './row-rule';
import { RowRuleEditor } from './RowRuleEditor';
import { compileRuleDraft, createRuleDraft, type RuleField } from './row-rule-draft';
import type { EditFailure } from './GuardedInput';
import './row-rule.css';

export function RowRuleDialog({ kind, value, fields, disabled, save, close }: { kind: BasicRowRuleKind; value: unknown; fields: RuleField[]; disabled?: boolean; save(rule: BasicRowRule | null, reviewed: boolean): EditFailure | null; close(): void }) {
    const [initial] = useState(() => basicRowRule(value));
    const sequence = useRef(0), id = () => String(++sequence.current);
    const [draft, setDraft] = useState(() => createRuleDraft(initial, id));
    const [changed, setChanged] = useState(false), [error, setError] = useState<EditFailure | null>(null), [discard, setDiscard] = useState(false);
    const title = kind === 'selection' ? '行选择条件' : '行展开条件', meaning = kind === 'selection' ? '条件成立时该行不可选。' : '条件成立时该行允许展开。';
    const attempt = (reviewed: boolean) => {
        if (disabled) return;
        if (!changed) { close(); return; }
        let rule: BasicRowRule | null;
        try { rule = compileRuleDraft(draft, fields); } catch (reason) { setError({ message: reason instanceof Error ? reason.message : '条件无效。', retry: false }); return; }
        const result = save(rule, reviewed); if (result) setError(result); else close();
    };
    const requestClose = () => { if (changed) setDiscard(true); else close(); };
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent title={title} description={meaning + ' 旧代码仍保留，可恢复来源。'}>
        {value != null && !initial && <p role="status" className="form-error">已有的行条件配置无法识别，应用新条件会替换该项，请先核对。</p>}
        <RowRuleEditor label={title} draft={draft} fields={fields} disabled={disabled} id={id} change={value => { setDraft(value); setChanged(true); setError(null); }} />
        {disabled && <p role="status" className="muted">当前表格不可编辑，草稿会保留。</p>}
        {error && <div><p role="alert" className="form-error">{error.message}</p>{error.retry && <Button size="sm" variant="secondary" disabled={disabled} onClick={() => attempt(true)}>按当前配置应用</Button>}</div>}
        <div className="dialog-actions"><Button onClick={requestClose}>取消</Button><Button variant="primary" disabled={disabled} onClick={() => attempt(false)}>应用条件</Button></div>
    </DialogContent></Dialog>{discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃行条件草稿" description="未应用的条件将被丢弃。"><div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={close}>放弃草稿</Button></div></DialogContent></Dialog>}</>;
}
