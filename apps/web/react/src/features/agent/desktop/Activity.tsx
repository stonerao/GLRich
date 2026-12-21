import { useEffect, useState } from 'react';
import { History, ListChecks, Maximize2, Minimize2, PanelRight, PictureInPicture2, SquarePen } from 'lucide-react';
import { IconButton, Menu, MenuContent, MenuItem, MenuTrigger } from '@w3d/ui';
import { desktopTabs, type DesktopTask } from '../../../desktop/tabs';
import type { AgentClient } from '@w3d/agent-react/core/client';

const taskChanged = 'glrich-agent-activity';
export function useActivity(enabled: boolean, client: AgentClient, title: string, status: string) {
    const [tasks, setTasks] = useState<DesktopTask[]>([]);
    useEffect(() => {
        if (!enabled) return;
        const refresh = () => setTasks(desktopTabs()?.tasks() ?? []);
        const notify = () => window.parent.dispatchEvent(new Event(taskChanged));
        window.parent.addEventListener(taskChanged, refresh);
        const remove = () => { delete window.glrichCurrentTask; notify(); };
        if (status) {
            window.glrichCurrentTask = {
                title, status, activate: () => {
                    if (!client.getSnapshot().visible) client.open();
                    window.dispatchEvent(new Event(taskChanged));
                },
            };
            window.addEventListener('pagehide', remove);
            notify();
        } else refresh();
        return () => {
            window.parent.removeEventListener(taskChanged, refresh);
            if (status) {
                window.removeEventListener('pagehide', remove);
                remove();
            }
        };
    }, [enabled, client, title, status]);
    return tasks;
}
export function useTaskFocus(jump: () => void) {
    useEffect(() => {
        window.addEventListener(taskChanged, jump);
        return () => window.removeEventListener(taskChanged, jump);
    }, [jump]);
}

interface ActionsProps {
    tasks: DesktopTask[];
    history: boolean;
    toggleHistory: () => void;
    onNew: () => void;
    blocked: boolean;
    wide: boolean;
    resize: () => void;
    docked: boolean;
    toggleDock?: () => void;
}
export function HeaderActions({ tasks, history, toggleHistory, onNew, blocked, wide, resize, docked, toggleDock }: ActionsProps) {
    return <div className="agent-header-actions">
        {!!tasks.length && <Menu modal={false}>
            <MenuTrigger asChild>
                <IconButton label={'页签任务 · ' + tasks.length} variant="ghost"><ListChecks size={17} /><span>{tasks.length}</span></IconButton>
            </MenuTrigger>
            <MenuContent align="end" className="agent-open-tasks">
                {tasks.map((task, index) => <MenuItem key={index} onSelect={task.activate}>
                    <span>{task.title}</span><small>{task.status}</small>
                </MenuItem>)}
            </MenuContent>
        </Menu>}
        <IconButton label={history ? '返回当前对话' : '会话历史'} aria-expanded={history} variant="ghost" onClick={toggleHistory}><History size={17} /></IconButton>
        <IconButton label="新建会话" disabled={blocked} variant="ghost" onClick={onNew}><SquarePen size={16} /></IconButton>
        {toggleDock && <IconButton label={docked ? '切换到浮窗' : '停靠到编辑器'} variant="ghost" onClick={toggleDock}>
            {docked ? <PictureInPicture2 size={17} /> : <PanelRight size={17} />}</IconButton>}
        <IconButton label={wide ? '恢复标准宽度' : '加宽阅读'} variant="ghost" onClick={resize}>
            {wide ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </IconButton>
    </div>;
}
