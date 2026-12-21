import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { requestData } from '../../../api/client';
import { extensionRequest } from '../../../desktop/extensions/api';
import { desktopAgentAvailable, desktopModelingAvailable } from '../../../desktop/tabs';
import { libraryEvent } from '../../../desktop/library/api';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { AgentHost } from '@w3d/agent-react/core/types';
import type { ComposerChoice } from '@w3d/agent-react/composer/Input';

interface Skill { id: string; name: string; source: string }
interface Catalog { enabled: boolean; revision: string; skills: Skill[]; placementPreview?: boolean }
interface Target { baseRevision: number; fingerprint: string; editorInstanceId: string; anchorId?: string }
export interface ModelTask extends Target {
    id: string; prompt: string; name?: string; skills: Skill[]; preview?: string; message?: string;
    attachmentIds?: string[];
    phase: 'planning' | 'modeling' | 'ready' | 'cancelled' | 'failed'; parent?: string;
    placement?: 'saved' | 'loaded' | 'undone';
    asset?: { id: string; name: string; url: string };
}
export const generating = (task: ModelTask) => task.phase === 'planning' || task.phase === 'modeling';
export const asksForBlender = (text: string) => /^(?:请|帮我|请帮我|麻烦)?\s*(?:用|使用|调用|通过|让|在)\s*blender(?:\s*mcp)?[^。？?\n]*(?:建模|创建|做|生成|制作|搭建|绘制|建一个|建个)/i.test(text.trim()) && !/[?？]/.test(text);
const call = <T,>(action: string, data: unknown, signal: AbortSignal) => extensionRequest<T>('/modeling/' + action, 'POST', data, signal);
const loadPreview = (data: unknown, signal: AbortSignal) => requestData<ArrayBuffer>('/desktop/extensions/modeling/preview', {
    baseURL: '', method: 'POST', data, signal, responseType: 'arraybuffer', headers: { 'X-GLRich-Builtins': '1' },
    transformResponse: [(body, headers) => String(headers?.['content-type']).includes('application/json') ? JSON.parse(new TextDecoder().decode(body)) : body],
});

export function useModeling(host: AgentHost, client: AgentClient, actor: string, draft: string, chat: string | null, visible: boolean) {
    const available = Boolean(host.modeling && host.projectId);
    const desktop = available && desktopModelingAvailable();
    const targetKey = host.modelingTarget ?? host.key, owner = JSON.stringify([actor, targetKey, draft]);
    const lifetime = useMemo(() => ({ controller: new AbortController(), get signal() { return this.controller.signal; } }), [owner, host.key]);
    const [catalog, setCatalog] = useState<Catalog>(), [siteSkills, setSiteSkills] = useState<{ id: string; title: string }[]>([]);
    const [selection, setSelection] = useState({ owner: '', blender: false, skills: [] as string[], parent: '' });
    const restored = useMemo(() => {
        try {
            const data = JSON.parse(sessionStorage.getItem('glrich.composer:' + owner) || 'null');
            if (data && Array.isArray(data.skills) && data.skills.every((id: unknown) => typeof id === 'string')) return { owner, skills: data.skills as string[], blender: desktop && data.blender === true, parent: String(data.parent || '') };
        } catch { /* 旧草稿可继续输入。 */ }
        return { owner, blender: false, skills: [] as string[], parent: '' };
    }, [owner, desktop]);
    const current = selection.owner === owner ? selection : restored;
    const [work, setWork] = useState<typeof lifetime | null>(null), [tasks, setTasks] = useState<ModelTask[]>([]);
    const [conflict, setConflict] = useState(''), [epoch, setEpoch] = useState(0), [error, setError] = useState('');
    const [targets, setTargets] = useState<Record<string, Target>>({});
    const [issue, setIssue] = useState<{ id: string; message: string }>();
    const [stage, setStage] = useState<{ id: string; text: string }>();
    const [preview, setPreview] = useState<{ id: string; loading: boolean }>();
    const previewController = useRef<AbortController | null>(null);
    const endPreview = useCallback(() => {
        previewController.current?.abort(); previewController.current = null; setPreview(undefined);
    }, []);
    const request = useRef({ key: '', id: '' }), lock = useRef<typeof lifetime | null>(null);
    const retryFiles = useRef<{ owner: string; ids: string[] } | undefined>(undefined);
    const busy = work === lifetime;
    const scope = { hostKey: targetKey, conversationId: chat, projectId: host.projectId };
    useEffect(() => {
        if (lifetime.signal.aborted) lifetime.controller = new AbortController();
        setTasks([]); setTargets({}); setConflict(''); setError(''); setStage(undefined); setIssue(undefined);
        return () => lifetime.controller.abort();
    }, [lifetime]);
    useEffect(() => {
        if (!desktop || !visible) return;
        // 桌面页签用 hidden 切换 iframe，浏览器不会为此触发文档 visibilitychange。
        const panel = window.frameElement?.closest('[role="tabpanel"]');
        const onVisibility = () => { if (document.hidden || panel?.hasAttribute('hidden')) endPreview(); };
        const observer = new MutationObserver(onVisibility);
        if (panel) observer.observe(panel, { attributes: true, attributeFilter: ['hidden'] });
        document.addEventListener('visibilitychange', onVisibility);
        return () => { observer.disconnect(); document.removeEventListener('visibilitychange', onVisibility); endPreview(); };
    }, [endPreview, lifetime, chat, visible, desktop, catalog?.enabled, catalog?.revision]);
    useEffect(() => {
        if (!visible || !available) return;
        const controller = new AbortController(), signal = AbortSignal.any([controller.signal, lifetime.signal]);
        if (!desktopAgentAvailable()) void requestData<{ skills: { id: string; title: string }[] }>('/ai/w3d/skills', { signal })
            .then(result => { if (!signal.aborted) setSiteSkills(result.skills); }).catch(() => {});
        if (desktop) void requestData<{ editorModeling?: number }>('/ai/desktop-capabilities', { signal })
            .then(caps => caps.editorModeling === 1 ? call<Catalog>('catalog', {}, signal) : undefined)
            .then(next => { if (!signal.aborted) setCatalog(next); }).catch(() => { if (!signal.aborted) setCatalog(undefined); });
        const refresh = () => setEpoch(value => value + 1);
        if (desktop) window.parent.addEventListener(libraryEvent, refresh);
        return () => { controller.abort(); if (desktop) window.parent.removeEventListener(libraryEvent, refresh); };
    }, [available, desktop, visible, lifetime, epoch]);
    useEffect(() => {
        if (!desktop || !catalog || !visible || !chat) return;
        const controller = new AbortController(), signal = AbortSignal.any([controller.signal, lifetime.signal]);
        let timer: ReturnType<typeof setTimeout>;
        const refresh = async () => {
            try {
                const rows = await call<ModelTask[]>('list', { conversationId: chat, projectId: host.projectId, hostKey: targetKey }, signal);
                if (signal.aborted) return;
                setTasks(rows);
                if (rows.some(generating)) timer = setTimeout(() => void refresh(), 1400);
            } catch (reason) {
                if (!signal.aborted) { setError(reason instanceof Error ? reason.message : '读取建模记录失败'); timer = setTimeout(() => void refresh(), 8000); }
            }
        };
        void refresh();
        return () => { controller.abort(); clearTimeout(timer); };
    }, [desktop, Boolean(catalog), visible, chat, targetKey, host.projectId, lifetime, epoch]);
    const activate = (blender: boolean, skills: string[], parent = '') => {
        const next = { owner, blender, skills, parent };
        setSelection(next); setError('');
        if (blender || skills.length) sessionStorage.setItem('glrich.composer:' + owner, JSON.stringify(next));
        else sessionStorage.removeItem('glrich.composer:' + owner);
    };
    function toggle(id: string, blender: boolean) {
        const ids = current.blender === blender ? current.skills : [];
        activate(blender, ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id], blender ? current.parent : '');
    }
    const choices: ComposerChoice[] = !available ? [] : [
        ...(desktop && catalog ? [{ key: 'plugin:blender', kind: 'plugin' as const, label: 'Blender', detail: '插件 · 建模并导出' + (catalog.enabled ? '' : ' · 已关闭'), select: () => activate(true, current.blender ? current.skills : [], current.parent) }] : []),
        ...(desktop && catalog ? catalog.skills.map(skill => ({ key: skill.id, label: skill.name, detail: 'Blender 技能 · ' + skill.source + ' · ' + skill.id, select: () => toggle(skill.id, true) })) : []),
        ...(!current.blender ? siteSkills.map(skill => ({ key: skill.id, label: skill.title, detail: 'W3D 技能 · ' + skill.id, select: () => toggle(skill.id, false) })) : []),
    ];
    async function run(operation: (signal: AbortSignal) => Promise<void>, taskId?: string) {
        if (lock.current === lifetime || lifetime.signal.aborted) return false;
        lock.current = lifetime; setWork(lifetime); setError(''); endPreview();
        try { await operation(lifetime.signal); return !lifetime.signal.aborted; }
        catch (reason) {
            if (!lifetime.signal.aborted) {
                if (taskId) report(taskId, reason);
                else setError(reason instanceof Error ? reason.message : '建模操作失败');
            }
            return false;
        }
        finally { if (!lifetime.signal.aborted) { setWork(null); setStage(undefined); } if (lock.current === lifetime) lock.current = null; }
    }
    const enable = () => run(async signal => {
        await extensionRequest('/builtin-blender/enable', 'POST', { enabled: true }, signal);
        setCatalog(await call<Catalog>('catalog', {}, signal));
    });
    async function start(prompt: string, modelId?: string, attachmentIds: string[] = [], skills = current.skills) {
        return run(async signal => {
            if (!catalog?.enabled) throw Error('请先点击「启用 Blender」');
            const target = await host.request(prompt); signal.throwIfAborted();
            const conversationId = await client.ensureConversation(target.projectId); signal.throwIfAborted();
            const payload = { ...scope, conversationId, modelId, prompt, skills, parent: current.parent || undefined,
                attachmentIds: attachmentIds.length ? attachmentIds : retryFiles.current?.owner === owner ? retryFiles.current.ids : [],
                editorInstanceId: host.key, pluginRevision: catalog.revision, baseRevision: target.baseRevision, fingerprint: target.context?.contentFingerprint,
                anchorId: target.context?.selectedComponentIds?.[0] };
            const key = JSON.stringify(payload);
            if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
            const task = await call<ModelTask>('start', { ...payload, id: request.current.id }, signal);
            signal.throwIfAborted();
            setTasks(rows => [...rows.filter(row => row.id !== task.id), task]); setEpoch(value => value + 1);
            request.current.key = ''; retryFiles.current = undefined; activate(false, []);
        });
    }
    const report = (id: string, reason: unknown) => {
        const message = reason instanceof Error ? reason.message : '建模操作失败';
        if (message.includes('场景版本已变化')) setConflict(id);
        setIssue({ id, message });
    };
    const togglePreview = async (task: ModelTask) => {
        endPreview();
        if (preview?.id === task.id || !host.modeling?.preview || !catalog?.enabled || !visible || busy) return;
        const controller = new AbortController();
        previewController.current = controller;
        const signal = AbortSignal.any([controller.signal, lifetime.signal]);
        setIssue(undefined); setPreview({ id: task.id, loading: true });
        try {
            await host.modeling.preview(task, () => loadPreview({ ...scope, id: task.id }, signal), signal, endPreview);
            if (!signal.aborted) setPreview({ id: task.id, loading: false });
        } catch (reason) {
            if (!signal.aborted) { endPreview(); report(task.id, reason); }
        }
    };
    const locate = (task: ModelTask) => {
        try { endPreview(); setIssue(undefined); host.modeling?.locate?.(task); }
        catch (reason) { report(task.id, reason); }
    };
    const act = (task: ModelTask, action: 'save' | 'place' | 'undo' | 'cancel' | 'check' | 'retry') => run(async signal => {
        const data = { ...scope, id: task.id };
        const progress = (text: string) => { if (!signal.aborted) setStage({ id: task.id, text }); };
        setIssue(undefined);
        try {
            if (action === 'cancel') { await call('cancel', data, signal); return; }
            const placement = host.modeling;
            if (!placement) throw Error('请回到原三维编辑器放置模型');
            if (action === 'check') {
                const here = await host.request(''); signal.throwIfAborted();
                const target = { baseRevision: here.baseRevision!, fingerprint: here.context!.contentFingerprint!,
                    editorInstanceId: host.key, anchorId: here.context!.selectedComponentIds?.[0] };
                setTargets(previous => ({ ...previous, [task.id]: target }));
                setConflict(''); return;
            }
            if (action === 'place') await placement.check(task, signal);
            progress(task.asset ? '正在核对项目模型' : '正在保存到项目模型库');
            const next = await call<ModelTask>('save', data, signal);
            signal.throwIfAborted();
            if (!next.asset) throw Error('未收到模型库保存回执，请重试');
            setTasks(rows => rows.map(row => row.id === task.id ? next : row));
            if (action === 'save') return;
            const target = { ...task, asset: next.asset };
            const release = host.lock?.();
            try {
                const receipt = async (state: ModelTask['placement']) => {
                    const row = await call<ModelTask>('receipt', { ...data, placement: state }, signal);
                    signal.throwIfAborted();
                    setTasks(rows => rows.map(item => item.id === task.id ? row : item));
                };
                progress(action === 'undo' ? '正在撤销添加并保存场景' : action === 'retry' ? '正在重试加载' : '正在添加模型并保存场景');
                await placement(target, action === 'place' ? 'add' : action, signal, async () => {
                    progress('正在加载模型');
                    if (action !== 'retry' || !next.placement || next.placement === 'undone') await receipt('saved');
                });
                await receipt(action === 'undo' ? 'undone' : 'loaded');
                setConflict('');
            } finally { release?.(); }
        } finally { if (!signal.aborted && action !== 'check') setEpoch(value => value + 1); }
    }, task.id);
    return { choices, current, catalog, siteSkills, tasks: tasks.map(task => targets[task.id] ? { ...task, ...targets[task.id] } : task),
        busy, error, conflict, enable, start, act, placement: host.modeling, issue, stage, preview, togglePreview, endPreview, locate,
        prepare: (skills: string[]) => { retryFiles.current = undefined; activate(true, skills); },
        clear: () => { retryFiles.current = undefined; activate(false, []); }, toggle,
        retry: (task: ModelTask) => { endPreview(); retryFiles.current = { owner, ids: task.attachmentIds ?? [] }; activate(true, task.skills.map(item => item.id), task.parent); client.setDraftText(task.prompt); },
        refine: (task: ModelTask) => { endPreview(); retryFiles.current = undefined; activate(true, task.skills.map(item => item.id), task.id); } };
}
