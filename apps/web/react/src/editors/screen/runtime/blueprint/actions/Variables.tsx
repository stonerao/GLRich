import { findComponentById, record, type DataRecord, type ScreenDocument } from '@w3d/screen-core';
import { Button, FieldRow, Select, type SelectOption } from '@w3d/ui';
import { pageVariableLabel, readVariableDefinitions } from '@w3d/variables';
import { ParameterValue } from '../parameters/Value';
import { TreeField } from '../parameters/TreeField';
import { useParameterOutputs } from '../parameters/Context';

export function targetVariables(document: ScreenDocument, targetType: string, ids: string[]) {
    if (targetType === 'sharedVariable') {
        try {
            return readVariableDefinitions(document.editCanvasConfig.variables).map(variable => ({
                name: variable.ref.name,
                label: pageVariableLabel(variable),
                type: variable.type,
                description: variable.description ?? ''
            }));
        } catch {
            return [];
        }
    }
    const targets = ids.map((id) => findComponentById(document, id));
    const single = targets.length === 1 && targets[0]?.key === 'W3DEditor' ? targets[0] : undefined;
    const project = record(single?.option.projectData);
    const source = project.sharedVariables ?? project.variables;
    return (Array.isArray(source) ? source : [])
        .map(record)
        .map((variable) => {
            const name = String(record(variable.ref).name || variable.name || '');
            return { name, label: name, type: String(variable.type || ''), description: String(variable.description || '') };
        })
        .filter((variable) => variable.name);
}

export function VariableSettings({
    config,
    document,
    targets,
    actionId,
    change,
    disabled
}: {
    config: DataRecord;
    document: ScreenDocument;
    targets: string[];
    actionId: string;
    change: (patch: DataRecord) => void;
    disabled: boolean;
}) {
    const type = String(config.targetType || (actionId === 'setVariable' ? 'sharedVariable' : 'componentValue'));
    const variables = targetVariables(document, type, targets),
        name = String(config.targetVariableName || ''),
        selected = variables.find((variable) => variable.name === name);
    const mode = String(config.targetVariableMode || 'value');
    const outputs = useParameterOutputs(),
        upstream = outputs.length > 0 && config.sourceMode !== 'custom';
    const options: SelectOption[] = [
        { value: 'componentValue', label: '组件值' },
        { value: 'sharedVariable', label: '页面变量' },
        { value: 'w3dVariable', label: '三维变量' }
    ];
    return (
        <section className="blueprint-fields">
            <FieldRow label="设置目标">
                <Select
                    label="设置目标"
                    value={type}
                    options={options}
                    disabled={disabled}
                    onValueChange={(targetType) =>
                        change({ targetType, targetVariableName: '', targetVariableMode: 'value' })
                    }
                />
            </FieldRow>
            {type !== 'componentValue' && (
                <>
                    <FieldRow label="目标变量名">
                        <TreeField
                            label="目标变量名"
                            value={name}
                            options={variables.map((variable) => ({
                                value: variable.name,
                                label: variable.label + (variable.type ? ' (' + variable.type + ')' : ''),
                                description: variable.description
                            }))}
                            disabled={disabled}
                            change={(targetVariableName) => change({ targetVariableName, targetVariableMode: 'value' })}
                        />
                    </FieldRow>
                    {type === 'w3dVariable' && targets.length !== 1 && (
                        <p className="muted">选择一个三维组件后可读取其项目变量。</p>
                    )}
                    {selected?.type === 'boolean' && (
                        <div className="blueprint-variable-actions" aria-label="布尔快捷操作">
                            {[
                                { value: 'value', label: '自定义值' },
                                { value: 'show', label: '开启' },
                                { value: 'hide', label: '关闭' },
                                { value: 'toggle', label: '切换' }
                            ].map((item) => (
                                <Button
                                    key={item.value}
                                    size="sm"
                                    disabled={disabled}
                                    variant={mode === item.value ? 'primary' : 'secondary'}
                                    onClick={() => change({ targetVariableMode: item.value })}
                                >
                                    {item.label}
                                </Button>
                            ))}
                        </div>
                    )}
                    {mode !== 'value' && selected?.type !== 'boolean' && (
                        <p className="muted">当前历史变量操作为 {mode}，重新选择变量可恢复赋值。</p>
                    )}
                </>
            )}
            {(type === 'componentValue' || mode === 'value') && (
                <>
                    <FieldRow label="事件输出模式">
                        <Select
                            label="事件输出模式"
                            value={String(config.sourceMode || 'upstreamOutput')}
                            disabled={disabled}
                            options={[
                                { value: 'upstreamOutput', label: '上游输出' },
                                { value: 'custom', label: '自定义来源' }
                            ]}
                            onValueChange={(sourceMode) => change({ sourceMode })}
                        />
                    </FieldRow>
                    {upstream ? (
                        <p className="muted">
                            将使用上游事件输出 {outputs.join('、')}。
                            <Button
                                size="sm"
                                variant="ghost"
                                disabled={disabled}
                                onClick={() => change({ sourceMode: 'custom' })}
                            >
                                自定义来源
                            </Button>
                        </p>
                    ) : (
                        <ParameterValue
                            config={config}
                            change={(patch) => change({ ...patch, sourceMode: 'custom' })}
                            disabled={disabled}
                        />
                    )}
                </>
            )}
        </section>
    );
}
