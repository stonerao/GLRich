import { ComponentSettings } from './actions/component/Settings';
import { RemoteSettings } from './actions/Remote';
import { record, walkComponents, type DataRecord, type ScreenDocument } from '@w3d/screen-core';
import {
    ACTION_OPTIONS,
    CONDITION_OPERATOR_OPTIONS,
    CONDITION_TYPE_OPTIONS,
    createBlueprintId,
    getDefaultActionConfig,
    type BlueprintNode,
    type BlueprintNodeData,
    type ComponentEventBlueprint,
    type TriggerOption
} from '@w3d/screen-core/blueprint';
import { Button, Checkbox, CommitTextField, FieldRow, Select, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import { DraftCode } from './DraftCode';
import { nodeLabels } from './model';
import { ParameterValue } from './parameters/Value';
import { BlueprintLiteralInput } from './parameters/Literal';
import { DataSettings } from './actions/Data';
import { VariableSettings } from './actions/Variables';
import { LayerSettings } from './actions/Layer';
import { SubrouteSettings } from './actions/Subroute';
import { W3DEventSettings } from './w3d/Event';
import { NavigationSettings } from './actions/Navigation';
import { DisplaySettings } from './actions/Display';
import { CustomCodeSettings } from './actions/code/Settings';
import { AnimationSettings } from './actions/Animation';
import { MessageSettings } from './actions/Message';
import { EventOutputs } from './EventOutputs';
import { ActionTargets } from './Targets';

type Edit = (update: (graph: ComponentEventBlueprint) => void) => void;
type Pending = (id: string, value: boolean) => void;

function ConfigField({
    name,
    label,
    config,
    change,
    disabled,
    kind = 'text',
    fallback,
    ...definition
}: {
    name: string;
    config: DataRecord;
    change: (patch: DataRecord) => void;
    disabled: boolean;
    fallback?: unknown;
} & Omit<ValueFieldDefinition, 'kind'> & { kind?: ValueFieldDefinition['kind'] }) {
    return (
        <FieldRow label={label}>
            <ValueField
                definition={{ label, kind, ...definition }}
                value={config[name] === undefined ? fallback : config[name]}
                disabled={disabled}
                onValueCommit={(value) => change({ [name]: value })}
            />
        </FieldRow>
    );
}

function ActionSettings({
    node,
    document,
    change,
    replace,
    disabled,
    pending
}: {
    node: BlueprintNode;
    document: ScreenDocument;
    change: (patch: DataRecord) => void;
    replace: (config: DataRecord) => void;
    disabled: boolean;
    pending: Pending;
}) {
    const config = record(node.data.actionConfig),
        action = node.data.action;
    if (!action) return null;
    const field = (name: string, definition: ValueFieldDefinition, fallback?: unknown) => (
        <ConfigField
            key={name}
            name={name}
            config={config}
            change={change}
            disabled={disabled}
            fallback={fallback}
            {...definition}
        />
    );
    return (
        <div className="blueprint-fields">
            {action.type === 'display' && <DisplaySettings config={config} change={change} disabled={disabled} />}
            {action.type === 'animation' && <AnimationSettings config={config} change={change} disabled={disabled} />}
            {action.type === 'message' && <MessageSettings config={config} change={change} disabled={disabled} />}
            {action.type === 'navigation' && <NavigationSettings config={config} internal={action.id === 'jumpToInternalPage'} change={change} disabled={disabled} />}
            {action.type === 'data' && (
                <DataSettings
                    config={config}
                    document={document}
                    targets={node.data.targetComponents || []}
                    change={change}
                    disabled={disabled}
                />
            )}
            {action.type === 'setValue' && (
                <VariableSettings
                    config={config}
                    document={document}
                    targets={node.data.targetComponents || []}
                    actionId={action.id}
                    change={change}
                    disabled={disabled}
                />
            )}
            {action.type === 'pageState' && (action.id === 'setSubroute'
                ? <SubrouteSettings config={config} change={change} disabled={disabled} />
                : <LayerSettings config={config} change={change} disabled={disabled} pending={pending} />)}
            {action.type === 'componentEvent' && (
                <ComponentSettings
                    config={config}
                    document={document}
                    targets={node.data.targetComponents || []}
                    disabled={disabled}
                    pending={pending}
                    change={change}
                />
            )}
            {action.type === 'delay' && field('duration', { label: '延迟时长', kind: 'number', min: 0, max: 3600, step: 0.1, unit: 's' }, 1)}
            {action.type === 'remoteControl' && (
                <RemoteSettings config={config} document={document} disabled={disabled} change={change} />
            )}
            {action.type === 'customCode' && <CustomCodeSettings key={node.id} config={config} document={document} label={action.name} disabled={disabled} pending={pending} change={change} />}
            <details>
                <summary>高级配置</summary>
                <DraftCode
                    label="动作高级配置 JSON"
                    value={config}
                    disabled={disabled}
                    pending={pending}
                    change={(next) => replace(record(next))}
                />
            </details>
        </div>
    );
}

export function BlueprintInspector({
    graph,
    node,
    document,
    triggers,
    disabled,
    staged = false,
    edit,
    remove,
    pending
}: {
    graph: ComponentEventBlueprint;
    node: BlueprintNode | undefined;
    document: ScreenDocument;
    triggers: TriggerOption[];
    disabled: boolean;
    staged?: boolean;
    edit: Edit;
    remove: () => void;
    pending: Pending;
}) {
    if (!node)
        return (
            <aside className="blueprint-inspector">
                <h3>节点属性</h3>
                <p className="muted">选择节点配置事件、条件或动作。</p>
            </aside>
        );
    const controlsDisabled = disabled || staged;
    const update = (patch: Partial<BlueprintNodeData>) =>
        edit((draft) => {
            const target = draft.nodes.find((item) => item.id === node.id)!;
            target.data = { ...target.data, ...patch };
        });
    const updateConfig = (patch: DataRecord) =>
        update({ actionConfig: { ...record(node.data.actionConfig), ...patch } });
    const field = (name: keyof BlueprintNodeData, definition: ValueFieldDefinition, fallback?: unknown) => (
        <FieldRow label={definition.label}>
            <ValueField
                definition={definition}
                value={node.data[name] === undefined ? fallback : node.data[name]}
                disabled={controlsDisabled}
                onValueCommit={(value) => update({ [name]: value })}
            />
        </FieldRow>
    );
    const flow = graph.flows.find((item) => item.eventNodeId === node.id),
        config = record(node.data.actionConfig);
    const conditions = node.data.simpleConditions || [];
    const variableSwitch = node.data.switchVariable !== undefined;
    const targets = [...walkComponents(document.componentList)].map((component) => ({
        id: component.id,
        label: component.chartConfig?.title || component.id
    }));
    for (const id of node.data.targetComponents || [])
        if (!targets.some((target) => target.id === id)) targets.push({ id, label: id + '（已移除）' });
    return (
        <aside className="blueprint-inspector">
            <header>
                <div>
                    <h3>{node.data.label}</h3>
                    <p className="muted">{nodeLabels[node.type]}</p>
                </div>
                {node.type !== 'componentRoot' && (
                    <Button variant="ghost" size="sm" disabled={controlsDisabled} onClick={remove}>
                        删除节点
                    </Button>
                )}
            </header>
            {node.type === 'componentRoot' ? (
                <p className="muted">
                    {graph.componentTitle}
                    <br />
                    {graph.componentId}
                </p>
            ) : (
                field('label', { label: '节点名称', kind: 'text' })
            )}
            {node.type === 'eventTrigger' && (
                <>
                    <FieldRow label="触发事件">
                        <ValueField
                            definition={{
                                label: '触发事件',
                                kind: 'select',
                                options: triggers.map((item) => ({ value: item.value, label: item.label }))
                            }}
                            value={node.data.trigger}
                            disabled={controlsDisabled}
                            onValueCommit={(value) =>
                                edit((draft) => {
                                    const trigger = triggers.find((item) => item.value === value)!;
                                    const target = draft.nodes.find((item) => item.id === node.id)!;
                                    Object.assign(target.data, {
                                        trigger: trigger.value,
                                        triggerLabel: trigger.label,
                                        triggerSource: trigger.source,
                                        label: trigger.label
                                    });
                                    draft.flows
                                        .filter((item) => item.eventNodeId === node.id)
                                        .forEach((item) =>
                                            Object.assign(item, {
                                                trigger: trigger.value,
                                                triggerLabel: trigger.label,
                                                triggerSource: trigger.source
                                            })
                                        );
                                })
                            }
                        />
                    </FieldRow>
                    {flow && (
                        <FieldRow label="启用此入口">
                            <Checkbox
                                aria-label="启用此入口"
                                checked={flow.enabled !== false}
                                disabled={controlsDisabled}
                                onCheckedChange={(value) =>
                                    edit((draft) => {
                                        draft.flows.find((item) => item.id === flow.id)!.enabled = value === true;
                                    })
                                }
                            />
                        </FieldRow>
                    )}
                    <p className="muted">后续动作可读取 mouseEvent.value、data、meta 等事件字段。</p>
                    <EventOutputs />
                    {String(node.data.trigger).startsWith('w3d') && (
                        <W3DEventSettings
                            key={node.id + ':' + node.data.trigger}
                            document={document}
                            componentId={graph.componentId}
                            data={node.data}
                            disabled={controlsDisabled}
                            change={update}
                        />
                    )}
                </>
            )}
            {node.type === 'condition' && (
                <>
                    {field(
                        'conditionType',
                        { label: '条件类型', kind: 'select', options: CONDITION_TYPE_OPTIONS },
                        'simple'
                    )}
                    {node.data.conditionType === 'custom'
                        ? field('customCondition', { label: '自定义条件', kind: 'multiline' })
                        : node.data.conditionType !== 'none' && (
                              <>
                                  {conditions.map((condition, index) => (
                                      <section className="blueprint-rule" key={index}>
                                          {(['left', 'right'] as const).map((side) => (
                                              <ParameterValue
                                                  key={side}
                                                  prefix={(side === 'left' ? '左值' : '右值') + (index + 1) + ' '}
                                                  config={{
                                                      sourceType: condition[side === 'left' ? 'leftType' : 'rightType'],
                                                      sourceValue:
                                                          condition[side === 'left' ? 'leftValue' : 'rightValue']
                                                  }}
                                                  disabled={controlsDisabled}
                                                  transforms={false}
                                                  multiple={false}
                                                  scalar
                                                  change={(patch) =>
                                                      update({
                                                          simpleConditions: conditions.map((value, at) =>
                                                              at === index
                                                                  ? {
                                                                        ...value,
                                                                        [side + 'Type']:
                                                                            patch.sourceType ||
                                                                            condition[
                                                                                side === 'left'
                                                                                    ? 'leftType'
                                                                                    : 'rightType'
                                                                            ],
                                                                        [side + 'Value']: patch.sourceValue
                                                                    }
                                                                  : value
                                                          )
                                                      })
                                                  }
                                              />
                                          ))}
                                          <ConfigField
                                              name="operator"
                                              label={'条件运算符 ' + (index + 1)}
                                              kind="select"
                                              options={CONDITION_OPERATOR_OPTIONS}
                                              config={record(condition)}
                                              change={(patch) =>
                                                  update({
                                                      simpleConditions: conditions.map((value, at) =>
                                                          at === index ? { ...value, ...patch } : value
                                                      )
                                                  })
                                              }
                                              disabled={controlsDisabled}
                                          />
                                          <Button
                                              size="sm"
                                              variant="ghost"
                                              disabled={controlsDisabled}
                                              onClick={() =>
                                                  update({
                                                      simpleConditions: conditions.filter((_, at) => at !== index)
                                                  })
                                              }
                                          >
                                              删除条件 {index + 1}
                                          </Button>
                                      </section>
                                  ))}
                                  <Button
                                      size="sm"
                                      variant="secondary"
                                      disabled={controlsDisabled}
                                      onClick={() =>
                                          update({
                                              simpleConditions: [
                                                  ...conditions,
                                                  {
                                                      leftType: 'event',
                                                      leftValue: 'value',
                                                      operator: '>',
                                                      rightType: 'static',
                                                      rightValue: '0'
                                                  }
                                              ]
                                          })
                                      }
                                  >
                                      添加条件
                                  </Button>
                              </>
                          )}
                </>
            )}
            {node.type === 'sequence' && (
                <FieldRow label="出口数量">
                    <ValueField
                        definition={{ label: '出口数量', kind: 'number', min: 1, max: 6, step: 1 }}
                        value={node.data.sequenceCount || 2}
                        disabled={controlsDisabled}
                        onValueCommit={(value) =>
                            edit((draft) => {
                                const count = Number(value);
                                draft.nodes.find((item) => item.id === node.id)!.data.sequenceCount = count;
                                draft.edges = draft.edges.filter(
                                    (edge) =>
                                        edge.source !== node.id ||
                                        !edge.sourceHandle?.startsWith('then_') ||
                                        Number(edge.sourceHandle.slice(5)) < count
                                );
                            })
                        }
                    />
                </FieldRow>
            )}
            {node.type === 'switch' && (
                <>
                    <FieldRow label="分流来源">
                        <Select label="分流来源" value={variableSwitch ? 'variable' : 'expression'} disabled={controlsDisabled}
                            options={[{ value: 'variable', label: '页面变量' }, { value: 'expression', label: '表达式' }]}
                            onValueChange={mode => update({ switchVariable: mode === 'variable' ? '' : undefined })} />
                    </FieldRow>
                    {variableSwitch ? <ParameterValue config={{ sourceType: 'variable', sourceValue: node.data.switchVariable }}
                        showSource={false} transforms={false} multiple={false} disabled={controlsDisabled}
                        prefix="分流变量 "
                        change={patch => update({ switchVariable: String(patch.sourceValue ?? '') })} /> :
                        field('switchExpression', { label: '分流表达式', kind: 'text' }, 'mouseEvent?.value')}
                    {(node.data.switchCases || []).map((item, index) => (
                        <section className="blueprint-rule" key={item.id}>
                            <FieldRow label={'分支名称 ' + (index + 1)}>
                                <CommitTextField
                                    label={'分支名称 ' + (index + 1)}
                                    value={item.label}
                                    disabled={controlsDisabled}
                                    onValueCommit={(label) =>
                                        update({
                                            switchCases: node.data.switchCases!.map((value) =>
                                                value.id === item.id ? { ...value, label } : value
                                            )
                                        })
                                    }
                                />
                            </FieldRow>
                            {variableSwitch ? <BlueprintLiteralInput label={'匹配值 ' + (index + 1)} value={item.value}
                                disabled={controlsDisabled} change={value => update({
                                    switchCases: node.data.switchCases!.map(previous => previous.id === item.id ? { ...previous, value } : previous)
                                })} /> : <FieldRow label={'匹配值 ' + (index + 1)}>
                                <CommitTextField
                                    label={'匹配值 ' + (index + 1)}
                                    value={String(item.value ?? '')}
                                    disabled={controlsDisabled}
                                    onValueCommit={(value) =>
                                        update({
                                            switchCases: node.data.switchCases!.map((previous) =>
                                                previous.id === item.id ? { ...previous, value } : previous
                                            )
                                        })
                                    }
                                />
                            </FieldRow>}
                            <Button
                                size="sm"
                                variant="ghost"
                                disabled={controlsDisabled}
                                onClick={() =>
                                    edit((draft) => {
                                        draft.nodes.find((value) => value.id === node.id)!.data.switchCases =
                                            node.data.switchCases!.filter((value) => value.id !== item.id);
                                        draft.edges = draft.edges.filter(
                                            (edge) => edge.source !== node.id || edge.sourceHandle !== 'case_' + item.id
                                        );
                                    })
                                }
                            >
                                删除分支 {index + 1}
                            </Button>
                        </section>
                    ))}
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={controlsDisabled}
                        onClick={() =>
                            update({
                                switchCases: [
                                    ...(node.data.switchCases || []),
                                    { id: createBlueprintId('case'), label: '新分支', value: '' }
                                ]
                            })
                        }
                    >
                        添加分支
                    </Button>
                </>
            )}
            {node.type === 'action' && (
                <>
                    <FieldRow label="执行动作">
                        <Select
                            label="执行动作"
                            value={node.data.action?.id || ''}
                            options={ACTION_OPTIONS.map((action) => ({ value: action.id, label: action.name }))}
                            disabled={controlsDisabled}
                            onValueChange={(id) => {
                                const action = ACTION_OPTIONS.find((item) => item.id === id)!;
                                update({
                                    action,
                                    label: action.name,
                                    actionConfig: getDefaultActionConfig(action),
                                    targetComponents: action.requiresComponents ? node.data.targetComponents || [] : []
                                });
                            }}
                        />
                    </FieldRow>
                    {(node.data.action?.requiresComponents || config.targetType === 'w3dVariable') && (
                        <ActionTargets options={targets} selected={node.data.targetComponents || []} disabled={controlsDisabled}
                            change={(targetComponents) => update({ targetComponents })} />
                    )}
                    <ActionSettings
                        key={node.data.action?.id}
                        node={node}
                        document={document}
                        change={updateConfig}
                        replace={(actionConfig) => update({ actionConfig })}
                        disabled={disabled}
                        pending={pending}
                    />
                </>
            )}
        </aside>
    );
}
