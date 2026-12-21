import { BaseEvent, EventLife, VisualEventTrigger } from '../enums.js';
import {
    generateDisplayActionCode,
    generateAnimationActionCode,
    generateMessageActionCode,
    generateNavigationActionCode,
    generateDataActionCode,
    generateSetValueActionCode,
    generatePageStateActionCode,
    generateComponentEventActionCode,
    generateRemoteControlActionCode,
    generateCustomCodeActionCode,
    generateDelayActionCode,
    generateConditionCode
} from '../code/index.js';
import { indentLines } from '../code/utils.js';
import { blueprintVariableExpression } from '../code/ConditionCodeGenerator.js';
import {
    BLUEPRINT_CODE_MARK,
    BLUEPRINT_CONFIG_PREFIX,
    type BlueprintEdge,
    type BlueprintNode,
    type ComponentEventBlueprint
} from '../types.js';
import {
    generateW3DTargetFilterCondition,
    generateW3DTargetFilterRuntimeCode,
    hasActiveW3DTargetFilter
} from './w3dTargetFilter.js';

function getControlEdges(edges: BlueprintEdge[]) {
    return edges.filter((edge) => (edge.kind || 'control') === 'control');
}

function sortEdges(edges: BlueprintEdge[]) {
    return [...edges].sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

function buildNodeMap(nodes: BlueprintNode[]) {
    return new Map(nodes.map((node) => [node.id, node]));
}

function getOutgoing(edges: BlueprintEdge[], sourceId: string, sourceHandle?: string) {
    return sortEdges(edges).filter((edge) => {
        if (edge.source !== sourceId) return false;
        if (sourceHandle === undefined) return true;
        return (edge.sourceHandle || '') === sourceHandle;
    });
}

function getAllFlowStartEdges(edges: BlueprintEdge[], eventNodeId: string) {
    return getOutgoing(edges, eventNodeId);
}

function getTriggerBranchLabel(flow: ComponentEventBlueprint['flows'][number], branchIndex: number, total: number) {
    const label = flow.triggerLabel || flow.trigger;
    return total > 1 ? `${label} #${branchIndex + 1}` : label;
}

function getSwitchCaseHandle(caseId: string) {
    return `case_${caseId}`;
}

function isLifecycleTrigger(trigger: string) {
    return trigger === EventLife.VNODE_BEFORE_MOUNT || trigger === EventLife.VNODE_MOUNTED;
}

function isW3DTrigger(trigger: string) {
    return String(trigger || '').startsWith('w3d');
}

function normalizeW3DEventOutputPath(value?: string) {
    const trimmed = String(value || '').trim();
    if (trimmed.startsWith('event:')) return trimmed.replace(/^event:/, '');
    if (trimmed.startsWith('event.')) return trimmed.replace(/^event\./, '');
    return trimmed;
}

function getPrimaryW3DEventOutputMapping(node?: BlueprintNode | null) {
    const mappings = Array.isArray(node?.data?.w3dEventOutputMappings) ? node?.data?.w3dEventOutputMappings : [];
    const mapping = mappings.find((item: any) => normalizeW3DEventOutputPath(item?.sourcePath || item?.outputPath));
    if (!mapping) return null;

    const path = normalizeW3DEventOutputPath(mapping.sourcePath || mapping.outputPath);
    return {
        path,
        label: String(mapping.label || path || '当前事件输出'),
        type: String(mapping.type || 'any'),
        sample: mapping.sample,
        componentId: mapping.componentId
    };
}

function generateW3DEventOutputRuntimeCode() {
    return `const __bpReadW3DEventOutputValue = (event, path) => {
  const normalizedPath = String(path || '').trim().replace(/^event[:.]/, '')
  if (!normalizedPath) return undefined
  const parts = normalizedPath.split('.').filter(Boolean)
  let current = event
  for (const part of parts) {
    if (current == null) return undefined
    const currentObject = Object(current)
    if (!Object.prototype.hasOwnProperty.call(currentObject, part)) return undefined
    current = currentObject[part]
  }
  return current
}
const __bpCreateW3DBranchEvent = (event, outputConfig) => {
  const baseEvent = event && typeof event === 'object' ? event : {}
  const value = __bpReadW3DEventOutputValue(baseEvent, outputConfig?.path)
  const oldOutput = baseEvent.output && typeof baseEvent.output === 'object' ? baseEvent.output : {}
  return {
    ...baseEvent,
    value,
    output: {
      ...oldOutput,
      value,
      path: outputConfig?.path || '',
      label: outputConfig?.label || outputConfig?.path || '',
      source: 'w3d'
    }
  }
}
`;
}

function createEmptyBaseEvent(oldBaseEvent?: Record<string, any>): Record<string, string | undefined> {
    const nextBaseEvent: Record<string, string | undefined> = {
        [BaseEvent.ON_CLICK]: undefined,
        [BaseEvent.ON_DBL_CLICK]: undefined,
        [BaseEvent.ON_MOUSE_ENTER]: undefined,
        [BaseEvent.ON_MOUSE_LEAVE]: undefined,
        [BaseEvent.ON_MOUNTED]: undefined,
        [VisualEventTrigger.DATA_CHANGE]: undefined
    };

    if (oldBaseEvent) {
        Object.keys(oldBaseEvent).forEach((trigger) => {
            if (!Object.prototype.hasOwnProperty.call(nextBaseEvent, trigger)) {
                nextBaseEvent[trigger] = undefined;
            }
        });
    }

    return nextBaseEvent;
}

function createEmptyAdvancedEvents(oldAdvancedEvents?: Record<string, any>): Record<string, string | undefined> {
    const nextAdvancedEvents: Record<string, string | undefined> = {
        [EventLife.VNODE_BEFORE_MOUNT]: undefined,
        [EventLife.VNODE_MOUNTED]: undefined
    };

    if (oldAdvancedEvents) {
        Object.keys(oldAdvancedEvents).forEach((trigger) => {
            if (!Object.prototype.hasOwnProperty.call(nextAdvancedEvents, trigger)) {
                nextAdvancedEvents[trigger] = undefined;
            }
        });
    }

    return nextAdvancedEvents;
}

function generateActionNodeCode(
    node: BlueprintNode,
    index: number,
    indent: string,
    eventVarName = 'mouseEvent',
    w3dBranchHasEventOutput = false
): string {
    const action = node.data.action;
    if (!action) return `${indent}// 动作节点未配置\n`;

    const actionConfig = node.data.actionConfig || {};
    const targetComponents = node.data.targetComponents || [];
    const context = {
        indent,
        varSuffix: `_bp${index}_${node.id.replace(/[^a-zA-Z0-9_]/g, '_')}`,
        eventIndex: index,
        eventVarName,
        w3dBranchHasEventOutput
    };

    if (action.type === 'display') {
        return generateDisplayActionCode(action.id as any, targetComponents, actionConfig as any, context);
    }
    if (action.type === 'animation') {
        return generateAnimationActionCode(targetComponents, actionConfig, context);
    }
    if (action.type === 'message') {
        return generateMessageActionCode(actionConfig, context);
    }
    if (action.type === 'navigation') {
        return generateNavigationActionCode(action.id as any, actionConfig as any, context);
    }
    if (action.type === 'data') {
        return generateDataActionCode(targetComponents, actionConfig as any, context);
    }
    if (action.type === 'setValue') {
        return generateSetValueActionCode(targetComponents, actionConfig as any, context);
    }
    if (action.type === 'pageState') {
        return generatePageStateActionCode(action.id, actionConfig, context);
    }
    if (action.type === 'componentEvent') {
        return generateComponentEventActionCode(targetComponents, actionConfig as any, context);
    }
    if (action.type === 'remoteControl') {
        return generateRemoteControlActionCode(actionConfig as any, context);
    }
    if (action.type === 'customCode') {
        return generateCustomCodeActionCode(actionConfig as any, context);
    }
    if (action.type === 'delay') {
        return generateDelayActionCode(actionConfig as any, context);
    }

    return `${indent}console.warn('[蓝图事件] 未支持的动作类型:', '${action.type}')\n`;
}

function compileSuccessors(
    nodeId: string,
    nodeMap: Map<string, BlueprintNode>,
    edges: BlueprintEdge[],
    visited: Set<string>,
    indent: string,
    counter: { value: number },
    sourceHandle?: string,
    eventVarName = 'mouseEvent',
    w3dBranchHasEventOutput = false
): string {
    let code = '';
    const outgoing = getOutgoing(edges, nodeId, sourceHandle);
    outgoing.forEach((edge) => {
        const target = nodeMap.get(edge.target);
        if (!target) return;
        code += compileNode(target, nodeMap, edges, visited, indent, counter, eventVarName, w3dBranchHasEventOutput);
    });
    return code;
}

function compileNode(
    node: BlueprintNode,
    nodeMap: Map<string, BlueprintNode>,
    edges: BlueprintEdge[],
    visited: Set<string>,
    indent: string,
    counter: { value: number },
    eventVarName = 'mouseEvent',
    w3dBranchHasEventOutput = false
): string {
    if (visited.has(node.id)) {
        return `${indent}console.warn('[蓝图事件] 已跳过重复节点，可能存在重复连线:', ${JSON.stringify(node.id)})\n`;
    }
    visited.add(node.id);

    if (node.type === 'action') {
        const index = counter.value++;
        let code = `${indent}// 节点：${commentLine(node.data.label || '执行动作')}\n`;
        code += generateActionNodeCode(node, index, indent, eventVarName, w3dBranchHasEventOutput);
        code += compileSuccessors(
            node.id,
            nodeMap,
            edges,
            visited,
            indent,
            counter,
            undefined,
            eventVarName,
            w3dBranchHasEventOutput
        );
        return code;
    }

    if (node.type === 'condition') {
        const conditionType = node.data.conditionType || 'simple';
        const { code: rawConditionCode, needsClose } = generateConditionCode(
            conditionType,
            node.data.customCondition,
            node.data.simpleConditions,
            eventVarName
        );
        const conditionHeader = rawConditionCode.trim()
            ? indentLines(rawConditionCode.trimEnd(), indent) + '\n'
            : `${indent}if (true) {\n`;

        let code = `${indent}// 节点：${commentLine(node.data.label || '判断条件')}\n`;
        code += conditionHeader;
        code += compileSuccessors(
            node.id,
            nodeMap,
            edges,
            new Set(visited),
            `${indent}  `,
            counter,
            'true',
            eventVarName,
            w3dBranchHasEventOutput
        );

        const falseCode = compileSuccessors(
            node.id,
            nodeMap,
            edges,
            new Set(visited),
            `${indent}  `,
            counter,
            'false',
            eventVarName,
            w3dBranchHasEventOutput
        );
        if (falseCode.trim()) {
            code += `${indent}} else {\n`;
            code += falseCode;
        }

        code += needsClose || conditionHeader.includes('if ') ? `${indent}}\n` : '';
        return code;
    }

    if (node.type === 'sequence') {
        const count = Math.max(1, Number(node.data.sequenceCount || 2));
        let code = `${indent}// 节点：${commentLine(node.data.label || '顺序执行')}\n`;
        Array.from({ length: count }).forEach((_, index) => {
            const branchCode = compileSuccessors(
                node.id,
                nodeMap,
                edges,
                new Set(visited),
                indent,
                counter,
                `then_${index}`,
                eventVarName,
                w3dBranchHasEventOutput
            );
            if (branchCode.trim()) {
                code += `${indent}// Then ${index + 1}\n`;
                code += branchCode;
            }
        });
        return code;
    }

    if (node.type === 'switch') {
        const variableMode = node.data.switchVariable !== undefined;
        const switchExpression = variableMode ? blueprintVariableExpression(node.data.switchVariable!) : node.data.switchExpression || `${eventVarName}?.value`;
        const cases = node.data.switchCases || [];
        const switchVar = `__bpSwitch_${counter.value++}_${node.id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
        let code = `${indent}// 节点：${commentLine(node.data.label || '多路分流')}\n`;
        code += `${indent}const ${switchVar} = ${switchExpression}\n`;

        cases.forEach((caseItem, index) => {
            const handle = getSwitchCaseHandle(caseItem.id);
            const branchCode = compileSuccessors(
                node.id,
                nodeMap,
                edges,
                new Set(visited),
                `${indent}  `,
                counter,
                handle,
                eventVarName,
                w3dBranchHasEventOutput
            );
            const conditionCode = variableMode
                ? `${switchVar} === ${JSON.stringify(caseItem.value)}`
                : `String(${switchVar}) === String(${JSON.stringify(caseItem.value || '')})`;
            code += `${indent}${index === 0 ? 'if' : 'else if'} (${conditionCode}) {\n`;
            code += branchCode.trim() ? branchCode : `${indent}  // 当前分支没有连接任何动作节点\n`;
            code += `${indent}}\n`;
        });

        const defaultCode = compileSuccessors(
            node.id,
            nodeMap,
            edges,
            new Set(visited),
            `${indent}  `,
            counter,
            'default',
            eventVarName,
            w3dBranchHasEventOutput
        );
        if (defaultCode.trim()) {
            code += cases.length ? `${indent}else {\n` : `${indent}if (true) {\n`;
            code += defaultCode;
            code += `${indent}}\n`;
        }
        return code;
    }

    if (node.type === 'reroute') {
        return compileSuccessors(
            node.id,
            nodeMap,
            edges,
            visited,
            indent,
            counter,
            undefined,
            eventVarName,
            w3dBranchHasEventOutput
        );
    }

    if (node.type === 'eventTrigger' || node.type === 'componentRoot') {
        return compileSuccessors(
            node.id,
            nodeMap,
            edges,
            visited,
            indent,
            counter,
            undefined,
            eventVarName,
            w3dBranchHasEventOutput
        );
    }

    return `${indent}// 未识别节点：${node.id}\n`;
}

function commentLine(value: string) {
    return value.replace(/[\r\n\u2028\u2029]/g, ' ');
}

function compileBlueprintToTriggerCode(blueprint: ComponentEventBlueprint, onlyTrigger?: string): Record<string, string | undefined> {
    const eventCodeMap: Record<string, string | undefined> = Object.create(null);
    const nodeMap = buildNodeMap(blueprint.nodes);
    const controlEdges = getControlEdges(blueprint.edges);
    const serializedBlueprint = JSON.stringify(blueprint).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

    const enabledFlows = blueprint.flows.filter((flow) => flow.enabled !== false && (onlyTrigger === undefined || flow.trigger === onlyTrigger));
    const flowGroups = enabledFlows.reduce((groups, flow) => {
        if (!groups.has(flow.trigger)) groups.set(flow.trigger, []);
        groups.get(flow.trigger)!.push(flow);
        return groups;
    }, new Map<string, ComponentEventBlueprint['flows']>());

    flowGroups.forEach((groupFlows, trigger) => {
        const triggerLabels = Array.from(new Set(groupFlows.map((flow) => flow.triggerLabel || flow.trigger)));
        let code = `${BLUEPRINT_CODE_MARK} - ${commentLine(triggerLabels.join(' / '))}\n`;
        code += `${BLUEPRINT_CONFIG_PREFIX} ${serializedBlueprint}\n`;
        if (isLifecycleTrigger(trigger)) {
            code += `const mouseEvent = e || {}\n`;
            code += `const chartEditStore = globalThis?.__GLRICH_CHART_EDIT_STORE__ || null\n`;
            code += `const sourceComponentId = ${JSON.stringify(blueprint.componentId || '')}\n`;
        }
        const needsW3DTargetFilter = groupFlows.some((flow) => {
            const eventNode = nodeMap.get(flow.eventNodeId);
            return hasActiveW3DTargetFilter(trigger, eventNode?.data.w3dTargetFilter);
        });
        if (needsW3DTargetFilter) {
            code += generateW3DTargetFilterRuntimeCode();
        }
        const needsW3DEventOutputRuntime =
            isW3DTrigger(trigger) &&
            groupFlows.some((flow) => {
                const eventNode = nodeMap.get(flow.eventNodeId);
                return !!getPrimaryW3DEventOutputMapping(eventNode);
            });
        if (needsW3DEventOutputRuntime) {
            code += generateW3DEventOutputRuntimeCode();
        }
        if (groupFlows.length > 1) {
            code += `// 同一触发事件共 ${groupFlows.length} 个入口，按蓝图分支顺序执行\n`;
        }

        groupFlows.forEach((flow, flowIndex) => {
            const eventNode = nodeMap.get(flow.eventNodeId);
            if (!eventNode) return;

            const counter = { value: 0 };
            code += `\n// 分支：${commentLine(getTriggerBranchLabel(flow, flowIndex, groupFlows.length))}\n`;
            code += `// FLOW_ID: ${commentLine(flow.id)}\n`;

            const startEdges = getAllFlowStartEdges(controlEdges, eventNode.id);
            if (startEdges.length === 0) {
                code += `// 当前事件没有连接任何动作节点\n`;
            } else {
                const hasFilter = hasActiveW3DTargetFilter(trigger, eventNode.data.w3dTargetFilter);
                const outputMapping = isW3DTrigger(trigger) ? getPrimaryW3DEventOutputMapping(eventNode) : null;
                const branchEventVarName = outputMapping
                    ? `__bpW3DEvent_${flowIndex}_${eventNode.id.replace(/[^a-zA-Z0-9_]/g, '_')}`
                    : 'mouseEvent';
                const branchIndent = hasFilter ? '  ' : '';
                const branchEventCode = outputMapping
                    ? `${branchIndent}const ${branchEventVarName} = __bpCreateW3DBranchEvent(mouseEvent, ${JSON.stringify(outputMapping)})\n`
                    : '';
                let branchCode = '';
                startEdges.forEach((edge) => {
                    const target = nodeMap.get(edge.target);
                    if (target) {
                        branchCode += compileNode(
                            target,
                            nodeMap,
                            controlEdges,
                            new Set([eventNode.id]),
                            branchIndent,
                            counter,
                            branchEventVarName,
                            !!outputMapping
                        );
                    }
                });
                if (hasFilter) {
                    code += `if (${generateW3DTargetFilterCondition(eventNode.data.w3dTargetFilter!)}) {\n`;
                    code += branchCode.trim() ? branchEventCode + branchCode : `  // No action nodes connected\n`;
                    code += `}\n`;
                } else {
                    code += branchCode.trim() ? branchEventCode + branchCode : branchCode;
                }
            }
        });
        eventCodeMap[trigger] = code;
    });

    return eventCodeMap;
}

export function compileBlueprintToEvents(
    blueprint: ComponentEventBlueprint,
    oldBaseEvent?: Record<string, any>,
    oldAdvancedEvents?: Record<string, any>
): {
    baseEvent: Record<string, string | undefined>;
    advancedEvents: Record<string, string | undefined>;
} {
    const baseEvent = createEmptyBaseEvent(oldBaseEvent);
    const advancedEvents = createEmptyAdvancedEvents(oldAdvancedEvents);
    const eventCodeMap = compileBlueprintToTriggerCode(blueprint);

    Object.entries(eventCodeMap).forEach(([trigger, code]) => {
        if (isLifecycleTrigger(trigger)) {
            advancedEvents[trigger] = code;
        } else {
            baseEvent[trigger] = code;
        }
    });

    return {
        baseEvent,
        advancedEvents
    };
}

export function compileBlueprintTrigger(blueprint: ComponentEventBlueprint, trigger: string) {
    return compileBlueprintToTriggerCode(blueprint, trigger)[trigger];
}

export function compileBlueprintToBaseEvent(
    blueprint: ComponentEventBlueprint,
    oldBaseEvent?: Record<string, any>
): Record<string, string | undefined> {
    return compileBlueprintToEvents(blueprint, oldBaseEvent).baseEvent;
}
