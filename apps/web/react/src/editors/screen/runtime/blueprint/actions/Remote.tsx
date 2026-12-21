import { BUSINESS_COMMANDS, record, type DataRecord, type ScreenDocument } from '@w3d/screen-core';
import { Button, FieldRow, Select } from '@w3d/ui';
import { fetchProject } from '../../../../../api/projects';
import { fetchRemoteComponents, remoteDisplayPages } from '../../../../../api/remote-targets';
import { readToken } from '../../../../../api/client';
import { useResource } from '../../../../../features/data/useResource';
import { usePageNavigation } from '../../../controls/navigation/Context';
import { TreeField } from '../parameters/TreeField';

export function RemoteSettings({
    config,
    document,
    disabled,
    change
}: {
    config: DataRecord;
    document: ScreenDocument;
    disabled: boolean;
    change: (patch: DataRecord) => void;
}) {
    const navigation = usePageNavigation(),
        token = readToken();
    const currentProjectId = navigation?.project.id || String(document.editCanvasConfig.projectId || '');
    const projectId = String(config.targetProjectId || ''),
        type = String(config.controlType || 'business');
    const project = useResource(
        JSON.stringify([currentProjectId, token]),
        (signal) => fetchProject(currentProjectId, signal),
        Boolean(currentProjectId)
    );
    const savedTarget = useResource(
        JSON.stringify([currentProjectId, projectId, token]),
        (signal) => fetchProject(projectId, signal),
        Boolean(projectId && projectId !== currentProjectId)
    );
    const selectedProject = projectId === currentProjectId ? project.data : savedTarget.data;
    const pages = remoteDisplayPages(selectedProject?.pages),
        pageOptions = pages.map((page) => ({ value: page.pageUid || page.id, label: page.pageName }));
    const pageId = String(config.targetPageUid || config.targetPageId || ''),
        page = pages.find((page) => page.id === pageId || page.pageUid === pageId);
    const pageUid = page?.pageUid || pageId;
    const components = useResource(
        JSON.stringify([currentProjectId, projectId, pageUid, type, token]),
        (signal) => fetchRemoteComponents(projectId, pageUid, signal),
        Boolean(selectedProject && page && type === 'event')
    );
    const targets = components.data || [],
        componentId = String(config.targetComponentId || ''),
        component = targets.find((target) => target.id === componentId);
    const command = String(config.businessCommand || 'nextPage'),
        definition = BUSINESS_COMMANDS.find((item) => item.key === command);
    return (
        <section className="blueprint-fields">
            <FieldRow label="远控类型">
                <Select
                    label="远控类型"
                    value={type}
                    disabled={disabled}
                    options={[
                        { value: 'business', label: '业务指令' },
                        { value: 'event', label: '组件事件' }
                    ]}
                    onValueChange={(controlType) => change({ controlType })}
                />
            </FieldRow>
            <FieldRow label="控制工程" hint="选择当前工程中已启用演示的展示页。">
                <TreeField
                    label="控制工程"
                    value={projectId}
                    options={project.data ? [{ value: project.data.id, label: project.data.projectName }] : []}
                    disabled={disabled || project.loading}
                    change={(targetProjectId) =>
                        change({
                            targetProjectId,
                            targetPageId: '',
                            targetPageUid: '',
                            targetComponentId: '',
                            targetTriggerKey: '',
                            componentAction: '',
                            commandParams: {}
                        })
                    }
                />
            </FieldRow>
            {selectedProject && projectId !== currentProjectId && (
                <p className="muted">已读取目标工程 {selectedProject.projectName}</p>
            )}
            {(project.loading || savedTarget.loading || components.loading) && (
                <p role="status" className="muted">
                    正在读取控制目标…
                </p>
            )}
            {(project.error || savedTarget.error || components.error) && (
                <p role="alert" className="form-error">
                    {project.error || savedTarget.error || components.error}
                    <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                            project.reload();
                            savedTarget.reload();
                            components.reload();
                        }}
                    >
                        重新加载控制目标
                    </Button>
                </p>
            )}
            {selectedProject && !project.loading && !pages.length && (
                <p role="status" className="muted">
                    当前工程没有启用演示的展示页。
                </p>
            )}
            {type === 'business' ? (
                <>
                    <FieldRow label="业务指令">
                        <Select
                            label="业务指令"
                            value={command}
                            options={BUSINESS_COMMANDS.map((item) => ({ value: item.key, label: item.label }))}
                            disabled={disabled}
                            onValueChange={(businessCommand) => change({ businessCommand, commandParams: {} })}
                        />
                    </FieldRow>
                    {definition?.params.map((param) => (
                        <FieldRow label={param.label} key={param.key}>
                            <TreeField
                                label={param.label}
                                value={String(record(config.commandParams)[param.key] || '')}
                                options={pageOptions}
                                disabled={disabled || !selectedProject}
                                change={(value) =>
                                    change({ commandParams: { ...record(config.commandParams), [param.key]: value } })
                                }
                            />
                        </FieldRow>
                    ))}
                </>
            ) : (
                <>
                    <FieldRow label="控制页面">
                        <TreeField
                            label="控制页面"
                            value={pageUid}
                            options={pageOptions}
                            disabled={disabled || !selectedProject}
                            change={(targetPageUid) =>
                                change({
                                    targetPageUid,
                                    targetPageId: targetPageUid,
                                    targetComponentId: '',
                                    targetTriggerKey: '',
                                    componentAction: ''
                                })
                            }
                        />
                    </FieldRow>
                    <FieldRow label="联动组件">
                        <TreeField
                            label="联动组件"
                            value={componentId}
                            options={targets.map((target) => ({ value: target.id, label: target.title || target.id }))}
                            disabled={disabled || !page || components.loading}
                            change={(targetComponentId) => {
                                const trigger =
                                    targets.find((target) => target.id === targetComponentId)?.triggers?.[0]?.key || '';
                                change({ targetComponentId, targetTriggerKey: trigger, componentAction: trigger });
                            }}
                        />
                    </FieldRow>
                    <FieldRow label="目标触发器">
                        <TreeField
                            label="目标触发器"
                            value={String(config.targetTriggerKey || config.componentAction || '')}
                            options={(component?.triggers || []).map((trigger) => ({
                                value: trigger.key,
                                label: trigger.label || trigger.key
                            }))}
                            disabled={disabled || !component}
                            change={(targetTriggerKey) =>
                                change({ targetTriggerKey, componentAction: targetTriggerKey })
                            }
                        />
                    </FieldRow>
                </>
            )}
        </section>
    );
}
