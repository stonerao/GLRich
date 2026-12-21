import { useState } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { readToken } from '../../api/client';
import { deleteAccess } from '../../api/data-access';
import { deleteDatasets } from '../../api/dataset-categories';
import { deleteModel } from '../../api/models';
import { datasetName, type Dataset } from './dataset';
import { useAction } from './useResource';

export function DatasetDeleteDialog({ items, close, done }: { items: Dataset[]; close: () => void; done: () => void }) {
    const action = useAction(), [actor] = useState(readToken);
    const single = items.length === 1 ? items[0] : undefined;
    async function remove() {
        if (readToken() !== actor) throw Error('登录身份已变化，请重新选择数据集');
        if (!single) return deleteDatasets(items.map(({ kind, value }) => ({ kind, id: value.id! })));
        if (single.kind === 'model') await deleteModel(single.value.id);
        else await deleteAccess(single.value.id!);
    }
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}>
        <DialogContent title={single ? '删除「' + datasetName(single) + '」？' : `删除所选的 ${items.length} 个数据集？`}
            description="删除后，绑定这些数据集的组件将无法读取数据。">
            <ul className="project-delete-list">{items.map(item => <li key={item.kind + ':' + item.value.id}>
                <strong>{datasetName(item)}</strong><span>{item.kind === 'model' ? item.value.modelCode : item.value.accessCode}</span>
            </li>)}</ul>
            {action.error && <p className="form-error" role="alert">{action.error}</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button>
                <Button variant="danger" loading={action.busy} disabled={action.busy} onClick={() => void action.run(remove, done)}>确认删除</Button></div>
        </DialogContent>
    </Dialog>;
}
