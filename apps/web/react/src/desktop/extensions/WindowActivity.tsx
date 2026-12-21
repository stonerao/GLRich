import { useEffect, useState } from 'react';
import { Button } from '@w3d/ui';
import { extensionRequest } from './api';

interface Activity { target: string; control: string; phase: string; active: boolean }

export function WindowActivity({ conversationId, projectId, stopChat }: { conversationId: string; projectId?: string; stopChat: () => void }) {
    const [activity, setActivity] = useState<Activity | null>(null), [error, setError] = useState('');
    const path = '/window/' + encodeURIComponent(conversationId) + (projectId ? '?projectId=' + encodeURIComponent(projectId) : '');
    useEffect(() => {
        const lifetime = new AbortController();
        let timer: ReturnType<typeof setTimeout>;
        async function refresh() {
            try {
                const result = await extensionRequest<Activity | null>(path, 'GET', undefined, lifetime.signal);
                if (!lifetime.signal.aborted) setActivity(result);
            } catch { if (!lifetime.signal.aborted) setActivity(null); }
            if (!lifetime.signal.aborted) timer = setTimeout(() => { void refresh(); }, document.hidden ? 5000 : 1200);
        }
        void refresh();
        return () => { lifetime.abort(); clearTimeout(timer); };
    }, [path]);
    if (!activity) return null;
    async function stop() {
        stopChat();
        try { setActivity(await extensionRequest<Activity | null>(path, 'DELETE')); }
        catch { setError('未收到停止回执，请核对窗口状态'); }
    }
    return <div className="react-agent-controls" aria-label="电脑操控">
        <span role="status">电脑操控 · {activity.target || '选择窗口'} · {activity.phase}{activity.control && ' · ' + activity.control}</span>
        {activity.active && <Button size="sm" onClick={() => { void stop(); }}>停止操控</Button>}
        {error && <span role="alert">{error}</span>}
    </div>;
}
