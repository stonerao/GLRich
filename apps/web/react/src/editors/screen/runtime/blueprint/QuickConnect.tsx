import { useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { MenuItem } from '@w3d/ui';
import { ACTION_OPTIONS, type ComponentEventBlueprint, type TriggerOption } from '@w3d/screen-core/blueprint';
import type { FlowMenuTarget } from '../../../../shared/flow/Surface';
import { connectionProblem, flowNodeFactories, flowNodes, nodeLabels, ports, type PaletteItem } from './model';

type Connection = Parameters<typeof connectionProblem>[1];
type Choice = { key: string; label: string } & (
    { item: PaletteItem; outputIndex?: number } | { connection: Connection }
);

function connectableGroups(target: FlowMenuTarget, graph: ComponentEventBlueprint, triggers: TriggerOption[]) {
    const existing: Choice[] = [], events: Choice[] = [], lifecycle: Choice[] = [], flow: Choice[] = [], actions: Choice[] = [];
    const source = graph.nodes.find(node => node.id === target.source?.source);
    const input = graph.nodes.find(node => node.id === target.input?.target);
    const fromRoot = source?.type === 'componentRoot', toFlow = Boolean(input && input.type !== 'eventTrigger');
    const fromFlow = Boolean(source && !fromRoot && ports(source).some(port => port.id === (target.source?.sourceHandle || 'out')));
    if (fromRoot || toFlow) {
        for (const trigger of triggers) {
            (trigger.source === 'lifecycle' ? lifecycle : events).push({
                key: trigger.value, label: trigger.label, item: { type: 'eventTrigger', payload: trigger },
            });
        }
    }
    if (fromFlow || toFlow) {
        for (const type of Object.keys(flowNodeFactories) as Array<keyof typeof flowNodeFactories>) {
            const outputs = toFlow ? ports(flowNodeFactories[type]()) : [{ label: '' }];
            outputs.forEach((port, outputIndex) => flow.push({
                key: type + ':' + outputIndex,
                label: nodeLabels[type] + (outputs.length > 1 ? ' · ' + port.label : ''),
                item: { type }, outputIndex,
            }));
        }
        for (const action of ACTION_OPTIONS) actions.push({
            key: action.id, label: action.name, item: { type: 'action', payload: { actionId: action.id } },
        });
    }
    for (const node of flowNodes(graph)) {
        const endpoints = target.source ? node.data.inputs : node.data.outputs;
        for (const port of endpoints) {
            const connection = target.source
                ? { ...target.source, target: node.id, targetHandle: port.id }
                : target.input && { ...target.input, source: node.id, sourceHandle: port.id };
            if (connection && !connectionProblem(graph, connection)) existing.push({
                key: node.id + ':' + port.id,
                label: node.data.label + (endpoints.length > 1 ? ' · ' + port.label : ''),
                connection,
            });
        }
    }
    return [{ label: '事件', choices: events }, { label: '生命周期', choices: lifecycle },
        { label: '流程', choices: flow }, { label: '动作', choices: actions },
        { label: '已有节点', choices: existing }].filter(group => group.choices.length);
}

export function QuickConnect({ target, graph, triggers, add, connect }: {
    target: FlowMenuTarget;
    graph: ComponentEventBlueprint;
    triggers: TriggerOption[];
    add(item: PaletteItem, outputIndex?: number): void;
    connect(connection: Connection): void;
}) {
    const groups = connectableGroups(target, graph, triggers);
    const [category, setCategory] = useState('');
    const active = groups.find(group => group.label === category) || groups[0];
    const categories = useRef<HTMLDivElement>(null), choices = useRef<HTMLDivElement>(null);
    if (!active) return <MenuItem disabled>当前端口没有可连接的节点</MenuItem>;
    return <div className="blueprint-quick-connect">
        <div ref={categories} className="blueprint-quick-categories" role="group" aria-label="节点分类">
            {groups.map(group => <MenuItem key={group.label} data-current={group === active || undefined}
                onFocus={() => setCategory(group.label)}
                onPointerEnter={event => { if (event.pointerType === 'mouse') setCategory(group.label); }}
                onSelect={event => {
                    event.preventDefault();
                    setCategory(group.label);
                    requestAnimationFrame(() => choices.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
                }}
                onKeyDown={event => {
                    if (event.key === 'ArrowRight') {
                        event.preventDefault();
                        choices.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
                    }
                }}>
                {group.label}<ChevronRight size={12} aria-hidden="true" />
            </MenuItem>)}
        </div>
        <div ref={choices} className="blueprint-quick-choices" role="group" aria-label={active.label}
            onKeyDown={event => {
                if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    categories.current?.querySelector<HTMLElement>('[data-current]')?.focus();
                }
            }}>
            {active.choices.map(choice => <MenuItem key={choice.key} onSelect={() => {
                if ('connection' in choice) connect(choice.connection);
                else add(choice.item, choice.outputIndex);
            }}>{choice.label}</MenuItem>)}
        </div>
    </div>;
}
