import { useRef, useState } from 'react';
import type { W3DSession } from '../../../core/index.js';
import { bulkMarkerPoints, type MarkerBulkOperation } from './operations.js';
import { markerRows, markerTarget } from './data.js';

interface Entry { before: unknown[]; after: unknown[] }
interface Log { id: string; time: string; text: string; pointIds: string[] }
export function usePointHistory(session: W3DSession, componentId: string) {
    const undoStack = useRef<Entry[]>([]), redoStack = useRef<Entry[]>([]);
    const [logs, setLogs] = useState<Log[]>([]), [, refresh] = useState(0);
    const log = (text: string, pointIds: string[] = []) => setLogs(previous => [{ id: crypto.randomUUID(), time: new Date().toLocaleTimeString('zh-CN', { hour12: false }), text, pointIds }, ...previous].slice(0, 20));
    const apply = (text: string, ids: string[], operation: MarkerBulkOperation) => {
        const component = markerTarget(session, componentId), before = markerRows(component.config.points);
        const next = bulkMarkerPoints(component.config, ids, operation);
        if (!session.execute({ type: 'update_component', id: componentId, config: { points: next } })) return;
        const after = markerRows(markerTarget(session, componentId).config.points);
        undoStack.current = [{ before, after }, ...undoStack.current].slice(0, 20); redoStack.current = [];
        log(text, ids); refresh(value => value + 1);
    };
    const undo = () => {
        const entry = undoStack.current[0];
        if (!entry) throw new Error('暂无可撤销操作');
        if (markerTarget(session, componentId).config.points !== entry.after) throw new Error('点位已被其他操作修改，请先清空局部历史');
        session.execute({ type: 'update_component', id: componentId, config: { points: entry.before } });
        undoStack.current = undoStack.current.slice(1); redoStack.current = [entry, ...redoStack.current].slice(0, 20);
        log('撤销上一步操作'); refresh(value => value + 1);
    };
    const redo = () => {
        const entry = redoStack.current[0];
        if (!entry) throw new Error('暂无可重做操作');
        if (markerTarget(session, componentId).config.points !== entry.before) throw new Error('点位已被其他操作修改，请先清空局部历史');
        session.execute({ type: 'update_component', id: componentId, config: { points: entry.after } });
        redoStack.current = redoStack.current.slice(1); undoStack.current = [entry, ...undoStack.current].slice(0, 20);
        log('重做上一步操作'); refresh(value => value + 1);
    };
    return { apply, undo, redo, logs, canUndo: undoStack.current.length > 0, canRedo: redoStack.current.length > 0,
        clearLogs: () => setLogs([]), clearHistory: () => { undoStack.current = []; redoStack.current = []; log('已清空局部撤销/重做栈'); refresh(value => value + 1); } };
}
