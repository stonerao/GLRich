import { useId, useRef, useState } from 'react';
import { ChevronRight, Pencil } from 'lucide-react';
import { Badge, Button, Checkbox, Input } from '@w3d/ui';
import type { VariableDraft } from '@w3d/contracts/schemas';
import { suggestVariableName, variableNameIssue } from './draft-names';

type ReviewRow = { id: string; draft: VariableDraft; selected: boolean };

export function VariableDraftReview({ drafts, existingNames, disabled, apply, saveSelected }: {
    drafts: VariableDraft[]; existingNames: ReadonlySet<string>; disabled?: boolean;
    apply: (draft: VariableDraft) => void; saveSelected: (drafts: VariableDraft[]) => void;
}) {
    const [rows, setRows] = useState<ReviewRow[]>(() => drafts.map(draft => ({ id: crypto.randomUUID(), draft, selected: true })));
    const id = useId(), lastIssue = useRef('');
    const selected = rows.filter(row => row.selected);
    const counts = new Map<string, number>();
    for (const { draft } of selected) {
        const name = draft.name.trim();
        counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const issues = rows.map(row => variableNameIssue(row.draft.name, existingNames, row.selected ? counts.get(row.draft.name.trim()) : 0));
    const blocked = rows.filter((row, index) => row.selected && issues[index]);
    const update = (id: string, change: (row: ReviewRow) => ReviewRow) => setRows(current => current.map(row => row.id === id ? change(row) : row));
    const rename = (id: string, name: string) => update(id, row => ({ ...row, draft: { ...row.draft, name } }));
    const nameInput = (row: ReviewRow) => `${id}-${row.id}`;
    const focusNextIssue = () => {
        const next = blocked[(blocked.findIndex(row => row.id === lastIssue.current) + 1) % blocked.length];
        lastIssue.current = next.id;
        const input = document.getElementById(nameInput(next));
        input?.scrollIntoView({ block: 'nearest' });
        input?.focus({ preventScroll: true });
    };
    const nameTaken = new Set([...existingNames, ...rows.map(row => row.draft.name.trim())]);

    return <>
        <div className="page-variable-review-toolbar">
            <label><Checkbox aria-label="全选变量" checked={selected.length === rows.length ? true : selected.length > 0 ? 'indeterminate' : false}
                disabled={disabled} onCheckedChange={checked => setRows(current => current.map(row => ({ ...row, selected: checked === true })))} />全选</label>
            <span className="muted" role="status">已选 {selected.length} / {rows.length}</span>
        </div>
        <ul className="page-variable-prompt-output" aria-label="AI 变量草稿">
            {rows.map((row, index) => {
                const { draft } = row, issue = issues[index], inputId = nameInput(row);
                const preview = JSON.stringify(draft.value), suggestion = issue ? suggestVariableName(draft.name, nameTaken) : '';
                return <li key={row.id} className="page-variable-review-row" data-conflict={Boolean(issue) || undefined}>
                    <div className="page-variable-review-row-head">
                        <Checkbox aria-label={`选择变量 ${index + 1}`} checked={row.selected} disabled={disabled}
                            onCheckedChange={checked => update(row.id, current => ({ ...current, selected: checked === true }))} />
                        <label className="page-variable-review-name" htmlFor={inputId}>
                            <Input id={inputId} aria-label={`变量名称 ${index + 1}`} aria-invalid={Boolean(issue)} aria-describedby={issue ? `${inputId}-issue` : undefined}
                                value={draft.name} disabled={disabled} autoComplete="off" onChange={event => rename(row.id, event.target.value)} />
                            <Pencil size={13} aria-hidden="true" />
                        </label>
                        <Badge>{draft.type}</Badge>
                    </div>
                    {issue && <div className="page-variable-review-issue">
                        <p id={`${inputId}-issue`} className="form-error">{issue}</p>
                        <Button size="sm" variant="ghost" title={suggestion} disabled={disabled} onClick={() => rename(row.id, suggestion)}>使用建议名称<span>{suggestion}</span></Button>
                    </div>}
                    <details className="page-variable-review-data">
                        <summary><ChevronRight size={14} aria-hidden="true" /><span>当前值</span><code title={preview}>{preview}</code></summary>
                        <pre>{JSON.stringify(draft.value, null, 2)}</pre>
                        {draft.defaultValue !== undefined && <div><span>默认值</span><pre>{JSON.stringify(draft.defaultValue, null, 2)}</pre></div>}
                    </details>
                    <div className="page-variable-review-meta">
                        {draft.description && <span className="muted" title={draft.description}>{draft.description}</span>}
                        <Button size="sm" variant="ghost" aria-label={`应用 ${draft.name} 到表单`} disabled={disabled}
                            onClick={() => apply({ ...draft, name: draft.name.trim() })}>应用到表单</Button>
                    </div>
                </li>;
            })}
        </ul>
        <footer className="page-variable-review-footer">
            {blocked.length > 0 && <div className="page-variable-review-blockers">
                <p className="form-error" role="status">{blocked.length} 项名称待处理，请改名后保存。</p>
                <Button size="sm" variant="ghost" onClick={focusNextIssue}>定位下一项</Button>
            </div>}
            {selected.length === 0 && <p className="muted" role="status">请选择要添加的变量。</p>}
            <Button size="sm" variant="primary" disabled={disabled || selected.length === 0 || blocked.length > 0}
                onClick={() => saveSelected(selected.map(({ draft }) => ({ ...draft, name: draft.name.trim() })))}>添加所选变量{selected.length > 0 ? `（${selected.length}）` : ''}</Button>
        </footer>
    </>;
}
