import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button, IconButton, Input, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import { useAction, useResource } from '../data/useResource';
import { assertActor } from '../organization/authority';
import { fetchCombinations, updateCombination, type ComponentCombination } from './api';
import { canEditCombination, type CombinationAuthority } from './permissions';

export function CombinationDrafts({ authority, keyword, disabled }: { authority: CombinationAuthority; keyword: string; disabled: boolean }) {
    const actor = readToken();
    const drafts = useResource(actor + ':' + authority.userId, signal => fetchCombinations({ status: 'draft' }, signal));
    const action = useAction();
    const [rename, setRename] = useState<{ value: ComponentCombination; actor: string; name: string } | null>(null);
    const query = keyword.trim().toLocaleLowerCase();
    const rows = drafts.data?.filter(value => canEditCombination(authority, value) && value.name.toLocaleLowerCase().includes(query));
    const cancel = () => { setRename(null); action.setError(''); };

    if (!drafts.loading && !drafts.error && !rows?.length) return null;
    return <section className="combination-drafts" aria-label="组合草稿" aria-busy={drafts.loading || action.busy}>
        <h3>组合草稿</h3>
        {drafts.loading && <Spinner label="读取组合草稿" />}
        {drafts.error && <><p role="alert" className="form-error">{drafts.error}</p><Button size="sm" onClick={drafts.reload}>重试读取草稿</Button></>}
        {action.error && <p role="alert" className="form-error">{action.error}</p>}
        {rows?.length ? <ul>{rows.map(value => <li key={value.id}>
            {rename?.value.id === value.id ? <form onSubmit={event => {
                event.preventDefault();
                const name = rename.name.trim();
                if (!name || disabled) return;
                if (name === value.name) { cancel(); return; }
                void action.run(async () => {
                    const allowed = canEditCombination(authority, value);
                    assertActor(rename.actor, allowed);
                    await updateCombination(value.id, { name, expectedRevisionToken: rename.value.revisionToken });
                    assertActor(rename.actor, allowed);
                }, () => { setRename(null); drafts.reload(); });
            }}>
                <Input aria-label="组合名称" autoFocus required maxLength={120} value={rename.name} disabled={action.busy || disabled}
                    onFocus={event => event.currentTarget.select()} onChange={event => setRename({ ...rename, name: event.target.value })}
                    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); cancel(); } }} />
                <div><Button size="sm" type="submit" variant="primary" disabled={disabled || action.busy || !rename.name.trim()}>保存</Button><Button size="sm" disabled={action.busy} onClick={cancel}>取消</Button></div>
            </form> : <div className="combination-draft-name">
                <span title={value.name}>{value.name}</span>
                <IconButton label={'重命名 ' + value.name} size="sm" disabled={disabled || action.busy} onClick={() => { action.setError(''); setRename({ value, actor, name: value.name }); }}><Pencil size={13} /></IconButton>
            </div>}
        </li>)}</ul> : null}
    </section>;
}
