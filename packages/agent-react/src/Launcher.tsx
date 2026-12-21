import type { Ref } from 'react';
import { Sparkles } from 'lucide-react';

export function AgentLauncher({ onOpen, busy, ref }: {
    onOpen(): void;
    busy: boolean;
    ref?: Ref<HTMLButtonElement>;
}) {
    return <button ref={ref} className="react-agent-launcher" type="button" aria-label="打开 AI 助手" title="打开 AI 助手" onClick={onOpen}>
        <Sparkles size={24} aria-hidden="true" />
        {busy && <span className="react-agent-launcher-status" aria-hidden="true" />}
    </button>;
}
