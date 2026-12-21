import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { findComponentById, record, type DataRecord, type ScreenDocument } from '@w3d/screen-core';
import { normalizeW3DProject } from '@w3d/editor-w3d-react/core';
import { listRuntimeComponents } from '@w3d/editor-w3d-react/host';
import { CameraArgumentsEditor, defaultCameraPayload } from '@w3d/editor-w3d-react';
import { Button, FieldRow } from '@w3d/ui';
import { readToken } from '../../../../../../api/client';
import { useResource } from '../../../../../../features/data/useResource';
import { useEmbeddedScenes } from '../../../../w3d/scope';
import { embeddedProjectData } from '../../../../w3d/source-model';
import { DraftCode } from '../../DraftCode';
import { TreeField } from '../../parameters/TreeField';
import { MethodArguments } from './Arguments';
import { authoredComponents, componentActions, methodArguments } from './model';

export function ComponentSettings({
    config,
    document,
    targets,
    disabled,
    pending,
    change
}: {
    config: DataRecord;
    document: ScreenDocument;
    targets: string[];
    disabled: boolean;
    pending: (id: string, dirty: boolean) => void;
    change: (patch: DataRecord) => void;
}) {
    const scenes = useEmbeddedScenes();
    useSyncExternalStore(scenes?.subscribe || (() => () => {}), scenes?.getSnapshot || (() => 0), () => 0);
    const target = targets.length === 1 ? findComponentById(document, targets[0]) : undefined;
    const runtime = target ? scenes?.runtime(target.id) : undefined,
        token = readToken(),
        projectData = embeddedProjectData(target);
    const project = useMemo(() => normalizeW3DProject(record(projectData)), [projectData]);
    const authored = useMemo(() => authoredComponents(target), [target]);
    const identity = useMemo(() => crypto.randomUUID(), [target?.id, projectData, runtime, token]);
    const resource = useResource(
        identity,
        async (signal) => {
            if (runtime) {
                await runtime.ready;
                signal.throwIfAborted();
                if (scenes?.runtime(target!.id) !== runtime || scenes.paused(target!.id))
                    throw Error('三维场景已变化，请刷新组件');
                const snapshot = {
                    getSnapshot: () => ({ document: project })
                };
                const result = listRuntimeComponents(snapshot, runtime);
                if (result.success && Array.isArray(result.components))
                    return { components: componentActions(result.components), live: true };
            }
            return { components: authoredComponents(target), live: false };
        },
        target?.key === 'W3DEditor'
    );
    const [dirtyFields, setDirtyFields] = useState<string[]>([]);
    const reportPending = useCallback(
        (id: string, dirty: boolean) => {
            setDirtyFields((before) => (dirty ? [...new Set([...before, id])] : before.filter((item) => item !== id)));
            pending(id, dirty);
        },
        [pending]
    );
    const components = resource.data?.components || authored,
        component = components.find((item) => item.value === config.sceneComponentId);
    const methods = component?.methodDefinitions || [],
        method = methods.find((item) => item.name === config.method);
    const args = Array.isArray(config.args) ? config.args : [],
        controlsDisabled = disabled || dirtyFields.length > 0;
    const isCameraMethod = (name: string) => component?.type === 'CameraJump' && ['jumptopoint', 'jumptomesh'].includes(name.toLowerCase());
    return (
        <section className="blueprint-fields">
            {target?.key !== 'W3DEditor' && (
                <p role="status" className="muted">
                    选择一个三维场景作为动作目标。
                </p>
            )}
            {resource.loading && (
                <p role="status" className="muted">
                    正在读取三维组件…
                </p>
            )}
            {resource.error && (
                <p role="alert" className="form-error">
                    {resource.error}
                </p>
            )}
            <FieldRow label="指定三维组件">
                <TreeField
                    label="指定三维组件"
                    value={String(config.sceneComponentId || '')}
                    options={components}
                    disabled={controlsDisabled || !target || resource.loading}
                    change={(sceneComponentId) => {
                        const selected = components.find((item) => item.value === sceneComponentId),
                            keep = selected?.methodDefinitions.some((item) => item.name === config.method);
                        change({
                            sceneComponentId,
                            sceneComponentType: selected?.type || '',
                            ...(keep ? {} : { method: '', args: [] })
                        });
                    }}
                />
            </FieldRow>
            <p className="muted">{resource.data?.live ? '已读取当前运行场景' : '使用已保存场景的组件目录'}</p>
            <Button size="sm" variant="ghost" disabled={controlsDisabled || resource.loading} onClick={resource.reload}>
                刷新三维组件
            </Button>
            <FieldRow label="组件方法">
                <TreeField
                    label="组件方法"
                    value={String(config.method || '')}
                    options={methods.map((method) => ({
                        value: method.name,
                        label: method.title || method.name,
                        description: method.description
                    }))}
                    disabled={controlsDisabled || !config.sceneComponentId}
                    change={(name) =>
                        change({ method: name, args: isCameraMethod(name) ? [defaultCameraPayload(name, project)] : methodArguments(methods.find((method) => method.name === name)) })
                    }
                />
            </FieldRow>
            {method?.description && <p className="muted">{method.description}</p>}
            {method && isCameraMethod(method.name) ? (
                <CameraArgumentsEditor
                    method={method.name}
                    args={args}
                    project={project}
                    runtime={runtime || null}
                    disabled={controlsDisabled}
                    onChange={(args) => change({ args })}
                />
            ) : method && (
                <MethodArguments
                    args={args}
                    method={method}
                    component={component}
                    components={components}
                    disabled={disabled}
                    pending={reportPending}
                    change={(args) => change({ args })}
                />
            )}
            <details>
                <summary>完整方法参数</summary>
                <DraftCode
                    label="组件方法参数 JSON"
                    value={args}
                    shape="array"
                    disabled={disabled}
                    pending={reportPending}
                    change={(args) => change({ args })}
                />
            </details>
        </section>
    );
}
