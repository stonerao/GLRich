import { useState } from 'react';
import { dataBlueprintOutputSchema, type DataBlueprintOutput } from '@w3d/contracts/schemas';
import { Button, Dialog, DialogTrigger, FieldRow, Spinner } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { Workflow } from 'lucide-react';
import { readToken } from '../../../../api/client';
import { fetchAccessBlueprintOutputs } from '../../../../api/data-access';
import { branchId, pathLabel } from '../../../../features/data/access/blueprint/branches';
import { useResource } from '../../../../features/data/useResource';
import { BlueprintPicker } from './BlueprintPicker';
import { fixedAccessBinding } from './fixed';

export function AccessBlueprintFields({ code, access, selection, change, inheritedLabel = '跟随数据集默认输出' }: {
    code: string; access: DataRecord; selection: unknown; change: (output?: DataBlueprintOutput) => void; inheritedLabel?: string;
}) {
    const [open, setOpen] = useState(false);
    const id = fixedAccessBinding(access)?.id;
    const key = JSON.stringify([readToken(), code, id]);
    const resource = useResource(key, signal => fetchAccessBlueprintOutputs(code, id, signal), Boolean(code));
    if (!code) return null;
    const output = dataBlueprintOutputSchema.safeParse(selection).data;
    const catalog = resource.data;
    let selectedLabel: string | undefined;
    if (selection === undefined) selectedLabel = inheritedLabel;
    else if (output?.kind === 'field' && catalog?.fields.some(path => branchId(path) === branchId(output.path)))
        selectedLabel = output.path.length ? pathLabel(output.path) : '完整返回结果';
    else if (output?.kind === 'program') {
        const program = catalog?.programs.find(item => item.id === output.programId);
        const selectedNode = program?.nodes.find(node => node.id === (output.nodeId ?? program.output));
        if (program && selectedNode) selectedLabel = program.name + ' · ' + (output.nodeId ? selectedNode.name : '默认输出');
    }
    const missing = Boolean(catalog && !selectedLabel);
    const catalogStatus = resource.loading ? <Spinner showLabel label="读取蓝图输出" /> : resource.error ?
        <div className="access-actions"><span role="alert" className="form-error">{resource.error}</span>
            <Button size="sm" onClick={resource.reload}>重试</Button></div> : null;
    return <>
        <FieldRow label="蓝图输出">
            <Dialog open={open} onOpenChange={setOpen}>
                {catalog ? <DialogTrigger asChild><button type="button" className="mogl-select-trigger" aria-label="选择蓝图输出"
                    aria-invalid={missing || undefined}>
                    <span className="mogl-search-select-value">{selectedLabel ?? '选择蓝图或节点'}</span>
                    <Workflow size={16} aria-hidden="true" />
                </button></DialogTrigger> : !open && catalogStatus}
                {open && <BlueprintPicker key={key} catalog={catalog} catalogStatus={catalogStatus} reloadCatalog={resource.reload}
                    selection={output} code={code} access={access} accessId={id}
                    inherited={selection === undefined} inheritedLabel={inheritedLabel} choose={next => {
                        change(next);
                        setOpen(false);
                    }} />}
            </Dialog>
        </FieldRow>
        {missing && <p className="form-error" role="alert">当前选中的蓝图或节点已失效，请重新选择。</p>}
    </>;
}
