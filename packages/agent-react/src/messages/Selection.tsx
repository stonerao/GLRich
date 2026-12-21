import { useSyncExternalStore } from 'react';
import { Button } from '@w3d/ui';
import type { AgentSelection } from '../core/types';

export function SelectionContext({ selection, disabled, onAsk }: { selection: AgentSelection; disabled: boolean; onAsk: (question: string) => void }) {
    const component = useSyncExternalStore(selection.subscribe, selection.getSnapshot);
    if (!component) return null;
    return <div className="react-agent-selection" aria-label="当前选中组件">
        <span title={component.name + ' (' + component.type + ')'}>已选中：{component.name} ({component.type})</span>
        <Button size="sm" disabled={disabled} onClick={() => { const question = selection.question(); if (question) onAsk(question); }}>询问此组件</Button>
    </div>;
}
