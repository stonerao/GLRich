import { useRef, useState } from 'react';
import { type ScreenComponent } from '@w3d/screen-core';
import { usePageControlContext } from '../../data/provider';

export function useContainerControl(component: ScreenComponent, field: 'activeTab' | 'open', editing: boolean) {
    const context = usePageControlContext(), source = component.option[field];
    const [local, setLocal] = useState<{ source: unknown; value: unknown } | null>(null), [error, setError] = useState('');
    const value = local && local.source === source ? local.value : source, current = useRef(value);
    current.current = value;
    return {
        value, error,
        change(value: unknown, label: string) {
            if (Object.is(current.current, value)) return false;
            const previous = current.current; current.current = value;
            try {
                if (editing && context?.session) {
                    context.session.updateComponent(component.id, draft => { draft.option[field] = value; }, { label });
                    context.session.select([component.id]);
                } else if (!editing && context?.eventsEnabled) context.scope.events.updateOption(component.id, { [field]: value });
                else setLocal({ source, value });
                setError(''); return true;
            } catch (reason) { current.current = previous; setError(reason instanceof Error ? reason.message : '容器状态更新失败'); return false; }
        }
    };
}
