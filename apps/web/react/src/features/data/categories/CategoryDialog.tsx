import { useState } from 'react';
import { Button, Dialog, DialogContent, Input, SearchSelect } from '@w3d/ui';
import { assignCategories, copyDatasets, createCategory, deleteCategory, editCategory, type DatasetRef } from '../../../api/dataset-categories';
import { useAction } from '../useResource';
import { normalizeCategorySearch, type CategoryNode } from './tree';

export type DatasetTransfer = { kind: 'assign'; items: DatasetRef[] } | { kind: 'copy'; items: DatasetRef[]; requestId: string };
export type CategoryOperation = { kind: 'create'; parent?: CategoryNode } |
    { kind: 'rename' | 'move' | 'delete'; node: CategoryNode } | (DatasetTransfer & { target?: string | null; error?: string });
const titles = { create: '新建分类', rename: '重命名分类', move: '移动分类', delete: '删除空分类', assign: '移动数据集', copy: '复制数据集' };

export async function transferDatasets(op: DatasetTransfer, target: string | null) {
    if (op.kind === 'copy') await copyDatasets(op.items, target, op.requestId);
    else await assignCategories(op.items, target);
}

export function CategoryDialog({ operation, nodes, close, done }: {
    operation: CategoryOperation; nodes: Map<string, CategoryNode>; close: () => void; done: (active?: string) => void;
}) {
    const [name, setName] = useState(operation.kind === 'rename' ? operation.node.name : '');
    const parentId = operation.kind === 'create' ? operation.parent?.id ?? null : null;
    const transfer = operation.kind === 'assign' || operation.kind === 'copy';
    const [target, setTarget] = useState(transfer ? operation.target ?? null : operation.kind === 'move' ? operation.node.parentId : parentId);
    const action = useAction(), naming = operation.kind === 'create' || operation.kind === 'rename';
    const choosing = operation.kind === 'create' || transfer || operation.kind === 'move';
    const targetLabel = operation.kind === 'create' ? '上级分类' : '目标位置';
    const options = [...nodes.values()].filter(n => operation.kind !== 'move' || !n.ancestors.includes(operation.node.id));
    async function submit() {
        switch (operation.kind) {
            case 'create': return (await createCategory(name.trim(), target)).id;
            case 'rename': await editCategory(operation.node.id, { name: name.trim() }); break;
            case 'move': await editCategory(operation.node.id, { parentId: target }); break;
            case 'delete': await deleteCategory(operation.node.id); return operation.node.parentId ?? 'all';
            case 'assign':
            case 'copy': await transferDatasets(operation, target); return target ?? 'unfiled';
        }
    }
    const description = transfer ? `已选择 ${operation.items.length} 个数据集` :
        operation.kind === 'create' ? undefined : operation.node.path;
    const error = action.error || (transfer && !action.busy && operation.error);
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}>
        <DialogContent title={titles[operation.kind]} description={description}>
            <form onSubmit={e => { e.preventDefault(); void action.run(submit, done); }}>
                {naming && <label className="dataset-category-field">分类名称<Input autoFocus maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>}
                {choosing && <div className="dataset-category-field"><span>{targetLabel}</span><SearchSelect label={targetLabel} value={target ?? 'root'}
                    searchPlaceholder="搜索分类名称或路径" emptyMessage="没有匹配的分类" normalizeSearch={normalizeCategorySearch} options={[
                    { value: 'root', label: transfer ? '未分类' : '根目录' }, ...options.map(n => ({ value: n.id, label: n.path }))
                ]} onValueChange={v => setTarget(v === 'root' ? null : v)} /></div>}
                {error && <p role="alert" className="form-error">{error}</p>}
                <div className="dialog-actions"><Button type="button" disabled={action.busy} onClick={close}>取消</Button>
                    <Button type="submit" variant={operation.kind === 'delete' ? 'danger' : 'primary'} disabled={action.busy || (naming && !name.trim())}>
                        {operation.kind === 'delete' ? '确认删除' : '确定'}</Button></div>
            </form>
        </DialogContent>
    </Dialog>;
}
