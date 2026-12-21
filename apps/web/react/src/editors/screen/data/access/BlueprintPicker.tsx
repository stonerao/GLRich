import { useState, type ReactNode } from 'react';
import { Button, DialogContent, Spinner } from '@w3d/ui';
import type { DataBlueprintOutput, DataBlueprintOutputCatalog } from '@w3d/contracts/schemas';
import type { DataRecord } from '@w3d/screen-core';
import { Boxes, Check, Workflow } from 'lucide-react';
import { fetchAccessBlueprintSample } from '../../../../api/data-access';
import { useDataPermissions } from '../../../../features/data/access/permissions';
import { useResource } from '../../../../features/data/useResource';
import { useAccessParameterContext } from '../provider';
import { BlueprintEditor } from './BlueprintEditor';
import { BlueprintPickerCanvas } from './BlueprintPickerCanvas';
import './blueprint-picker.css';

export function BlueprintPicker({ catalog, catalogStatus, reloadCatalog, selection, inheritedLabel, inherited, choose, code, access, accessId }: {
    catalog: DataBlueprintOutputCatalog | null; catalogStatus: ReactNode; reloadCatalog: () => void;
    selection?: DataBlueprintOutput; inheritedLabel: string; inherited: boolean;
    choose: (next?: DataBlueprintOutput) => void;
    code: string; access: DataRecord; accessId?: string;
}) {
    const [view, setView] = useState(selection?.kind === 'program' ? selection.programId : 'fields');
    const [interactive, setInteractive] = useState(false);
    const [editing, setEditing] = useState(false);
    const { canManage } = useDataPermissions();
    const { parameters, error } = useAccessParameterContext(access);
    const sample = useResource(String(interactive), signal => {
        if (error) throw Error(error);
        return fetchAccessBlueprintSample(code, accessId, parameters, interactive, signal);
    });
    const result = sample.data?.kind === 'ready' ? sample.data : undefined;
    const program = catalog?.programs.find(item => item.id === view);
    const defaultNode = program?.nodes.find(node => node.id === program.output);
    const refreshResult = sample.loading ? <Spinner showLabel label="读取实际结果" /> : <Button size="sm" variant="ghost"
        onClick={() => interactive ? sample.reload() : setInteractive(true)}>{result ? '刷新结果' : '加载实际结果'}</Button>;
    return <DialogContent className="blueprint-picker-dialog" title="选择蓝图输出"
        description="点击画布中的节点，即可将其设为当前组件使用的输出。">
        {catalog ? <div className="blueprint-picker-layout">
            <nav className="blueprint-picker-navigation" aria-label="可查看的蓝图">
                <Button type="button" variant="ghost" aria-pressed={!program} onClick={() => setView('fields')}>
                    <Boxes size={16} aria-hidden="true" /><span>返回结果</span>
                </Button>
                {catalog.programs.map(item => <Button type="button" size="sm" key={item.id} variant="ghost"
                    title={item.name} aria-pressed={program?.id === item.id} onClick={() => setView(item.id)}>
                    <Workflow size={16} aria-hidden="true" /><span>{item.name}</span>
                </Button>)}
            </nav>
            <div className="blueprint-picker-workspace">
                <div className="blueprint-picker-toolbar">
                    <strong title={program?.name}>{program?.name ?? '返回结果'}</strong>
                    {program && defaultNode && <Button size="sm" onClick={() => choose({ kind: 'program', programId: program.id })}>
                        使用此蓝图的默认输出
                    </Button>}
                    {program && !program.nodes.length && <span className="muted" role="status">此蓝图暂无处理节点</span>}
                    {canManage && <Button size="sm" onClick={() => setEditing(true)}>编辑蓝图</Button>}
                    {refreshResult}
                    <Button size="sm" variant="ghost" onClick={() => choose()}>
                        {inherited && <Check size={15} aria-hidden="true" />}{inheritedLabel}
                    </Button>
                </div>
                {sample.error && <p className="form-error" role="alert">{sample.error}</p>}
                <BlueprintPickerCanvas key={(program?.id ?? 'fields') + ':' + Boolean(result)} catalog={catalog} program={program}
                    sample={result} selection={selection} choose={choose} />
            </div>
        </div> : catalogStatus}
        {editing && canManage && <BlueprintEditor code={code} accessId={accessId} programId={program?.id}
            sample={result} sampleError={sample.error} refreshResult={refreshResult} close={() => setEditing(false)} saved={() => {
                setEditing(false);
                reloadCatalog();
            }} />}
    </DialogContent>;
}
