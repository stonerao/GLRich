import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Dialog, DialogContent, Spinner, useToast } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { fetchAccess, fetchAccessByCode, saveAccessBlueprint } from '../../../../api/data-access';
import { useBranches, withBranchLayout } from '../../../../features/data/access/blueprint/branches';
import { BlueprintWorkspace } from '../../../../features/data/access/blueprint/Workspace';
import { usePendingInputs } from '../../../../features/data/pending-inputs';
import { useAction, useResource } from '../../../../features/data/useResource';

export function BlueprintEditor({ code, accessId, programId, sample, sampleError, refreshResult, close, saved }: {
    code: string; accessId?: string; programId?: string; sample?: { value: unknown }; sampleError: string; refreshResult: ReactNode;
    close: () => void; saved: () => void;
}) {
    const actor = readToken();
    const definition = useResource(JSON.stringify([actor, code, accessId]), async signal => {
        const data = accessId ? await fetchAccess(accessId, signal) : await fetchAccessByCode(code, signal);
        if (!data.id || data.accessCode !== code) throw Error('绑定的数据集已变化，请重新选择');
        return data;
    });
    const baseline = useMemo(() => {
        const { resultBlueprint, resultBlueprintPositions, resultBlueprintPrograms } = definition.data?.blueprintData ?? {};
        return { resultBlueprint, resultBlueprintPositions, resultBlueprintPrograms };
    }, [definition.data]);
    const [draft, setDraft] = useState<DataRecord>();
    const blueprint = draft ?? baseline;
    const current = useRef(blueprint);
    current.current = blueprint;
    const inputs = usePendingInputs(true);
    const action = useAction();
    const feedback = useToast();
    const branches = useBranches({ saved: blueprint,
        change: layout => setDraft(before => withBranchLayout(before ?? baseline, layout)) });
    const dirty = JSON.stringify(blueprint) !== JSON.stringify(baseline);
    const save = () => {
        const id = definition.data?.id;
        if (!id) return;
        inputs.commitFocused();
        if (inputs.hasPending()) { action.setError('请先修正尚未提交的输入'); return; }
        void action.run(() => {
            if (readToken() !== actor) throw Error('登录身份已变化，请重新打开蓝图');
            return saveAccessBlueprint(id, baseline, current.current);
        }, () => {
            if (readToken() !== actor) return;
            feedback.success('已保存数据蓝图');
            saved();
        });
    };

    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}>
        <DialogContent className="blueprint-picker-dialog" title="编辑数据蓝图" showClose={!action.busy}
            description={definition.data && '保存后会更新数据集「' + definition.data.accessName + '」的蓝图。'} headerActions={refreshResult}>
            {definition.loading && <Spinner showLabel label="读取数据蓝图" />}
            {definition.error && <div className="access-actions"><span className="form-error" role="alert">{definition.error}</span>
                <Button size="sm" onClick={definition.reload}>重试</Button></div>}
            {definition.data && <section aria-label="编辑蓝图" ref={inputs.root} {...inputs.events}>
                {sampleError && <p role="alert" className="form-error">{sampleError}</p>}
                <BlueprintWorkspace branches={branches} blocked={action.busy} loaded={Boolean(sample)} value={sample?.value}
                    initialProgramId={programId ?? null} configuration={blueprint.resultBlueprintPrograms}
                    change={resultBlueprintPrograms => setDraft(before => ({ ...(before ?? baseline), resultBlueprintPrograms }))} />
                {action.error && <p role="alert" className="form-error">{action.error}</p>}
                <div className="dialog-actions">
                    <Button variant="ghost" disabled={action.busy} onClick={close}>取消</Button>
                    <Button variant="primary" disabled={action.busy || (!dirty && !inputs.dirty)} onClick={save}>
                        {action.busy ? '正在保存…' : '保存蓝图'}
                    </Button>
                </div>
            </section>}
        </DialogContent>
    </Dialog>;
}
