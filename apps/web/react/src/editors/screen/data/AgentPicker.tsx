import { useState } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { fetchAccesses } from '../../../api/data-access';
import type { AgentDataSelection } from '../../../api/agent/types';
import { useResource } from '../../../features/data/useResource';
import { AccessPicker } from './access/Picker';
import { ModelPicker } from './model/Picker';

export function AgentDataPicker({ source, current, choose, close }: {
    source: 'all' | 'access' | 'model';
    current?: AgentDataSelection;
    choose: (data: AgentDataSelection) => void;
    close: () => void;
}) {
    const [kind, setKind] = useState(source);
    const accesses = useResource('agent-data-access', signal => fetchAccesses(undefined, signal), kind === 'access');
    if (kind === 'access') return <AccessPicker
        items={(accesses.data ?? []).filter(item => item.status !== 0)} selected={current?.kind === 'access' ? current.resourceId || current.key : ''}
        type="all" loading={accesses.loading} error={accesses.error} reload={accesses.reload}
        choose={item => choose({ kind: 'access', key: item.accessCode, resourceId: item.id, name: item.accessName || item.accessCode })} close={close} forAgent />;
    if (kind === 'model') return <ModelPicker
        current={current?.kind === 'model' ? current.key : ''} sourceId=""
        choose={item => choose({ kind: 'model', key: item.id, name: item.modelName })} close={close} forAgent />;
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="为 Agent 选择数据" description="选择本页对话要参考的数据。">
        <div className="dialog-actions">
            <Button onClick={() => setKind('access')}>数据接入</Button>
            <Button onClick={() => setKind('model')}>数据模型</Button>
        </div>
    </DialogContent></Dialog>;
}
