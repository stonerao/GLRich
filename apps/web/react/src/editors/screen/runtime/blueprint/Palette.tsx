import type { DragEvent } from 'react';
import { ACTION_OPTIONS, type TriggerOption } from '@w3d/screen-core/blueprint';
import { Button } from '@w3d/ui';
import { blueprintMime, nodeLabels, type PaletteItem } from './model';

export function BlueprintPalette({
    triggers,
    disabled,
    add
}: {
    triggers: TriggerOption[];
    disabled: boolean;
    add: (item: PaletteItem) => void;
}) {
    const drag = (event: DragEvent<HTMLButtonElement>, item: PaletteItem) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData(blueprintMime, JSON.stringify(item));
    };
    const item = (label: string, value: PaletteItem) => (
        <Button
            key={value.type === 'eventTrigger' ? 'event:' + (value.payload as TriggerOption).value : value.type === 'action' ? 'action:' + (value.payload as { actionId: string }).actionId : value.type}
            className="blueprint-palette-item"
            variant="secondary"
            disabled={disabled}
            draggable={!disabled}
            onDragStart={(event) => drag(event, value)}
            onClick={() => add(value)}
        >
            {label}
        </Button>
    );
    return (
        <aside className="blueprint-palette" aria-label="蓝图节点库">
            <h3>事件</h3>
            {triggers
                .filter((trigger) => trigger.source !== 'lifecycle')
                .map((trigger) => item(trigger.label, { type: 'eventTrigger', payload: trigger }))}
            <h3>生命周期</h3>
            {triggers
                .filter((trigger) => trigger.source === 'lifecycle')
                .map((trigger) => item(trigger.label, { type: 'eventTrigger', payload: trigger }))}
            <h3>流程</h3>
            {(['condition', 'sequence', 'switch', 'reroute'] as const).map((type) => item(nodeLabels[type], { type }))}
            <h3>动作</h3>
            {ACTION_OPTIONS.map((action) => item(action.name, { type: 'action', payload: { actionId: action.id } }))}
        </aside>
    );
}
