import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, IconButton, Input } from '@w3d/ui';
import type { ScreenDocument } from '@w3d/screen-core';
import type { Project, ProjectSourceChange } from '../../../../api/projects';
import { requestVariableOptions } from '../RequestVariables';
import { SourceEditor } from './Editor';
import { projectInventory, type SourceEntry, type SourceUsage } from './inventory';
import './style.css';

export function ProjectDataPanel({ project, pageUid, document, revision, disabled, locate, save }: { project: Project; pageUid: string; document: ScreenDocument;
    revision: number; disabled: boolean; locate: (usage: SourceUsage) => void; save: (change: ProjectSourceChange, revision: number) => Promise<void> }) {
    const [query, setQuery] = useState(''), [edit, setEdit] = useState<{ entry?: SourceEntry; revision: number } | null>(null);
    const { entries, errors } = useMemo(() => projectInventory(project, pageUid, document), [project, pageUid, document]);
    const visible = entries.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()));
    const used = visible.filter(item => item.uses.length), unused = visible.filter(item => !item.uses.length);
    const row = (item: SourceEntry) => {
        const pages = new Map<string, SourceUsage[]>();
        for (const use of item.uses) {
            const uses = pages.get(use.pageUid);
            if (uses) uses.push(use); else pages.set(use.pageUid, [use]);
        }
        return <details key={item.key} className="screen-project-source"><summary><span>{item.name}</span><small>{item.kind} · {pages.size} 页 · {item.uses.length} 个组件</small></summary>
            {item.http && <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setEdit({ entry: item, revision })}>{item.source ? '编辑接口' : '提升为项目接口'}</Button>}
            {[...pages].map(([uid, uses]) => <div key={uid}><strong>{uses[0].pageName}</strong>{uses.map(use => <Button key={use.componentId} variant="ghost" size="sm" disabled={disabled} onClick={() => locate(use)}>{use.componentName}</Button>)}</div>)}
        </details>;
    };
    return <section className="screen-project-data"><header><strong>项目数据</strong><IconButton variant="ghost" label="新建项目接口" disabled={disabled} onClick={() => setEdit({ revision })}><Plus size={15} /></IconButton></header>
        <Input aria-label="搜索项目数据" placeholder="搜索接口或数据集…" value={query} onChange={event => setQuery(event.target.value)} />
        {errors.length > 0 && <p role="alert" className="form-error">无法读取页面：{errors.join('、')}</p>}
        {used.length ? used.map(row) : <p className="muted">{query ? '没有匹配的已用数据' : '项目暂无正在使用的接口或数据集'}</p>}
        {unused.length > 0 && <details><summary>未使用（{unused.length}）</summary>{unused.map(row)}</details>}
        {edit && <SourceEditor entry={edit.entry} variables={requestVariableOptions(document.editCanvasConfig)} close={() => setEdit(null)} save={change => save(change, edit.revision)} />}
    </section>;
}
