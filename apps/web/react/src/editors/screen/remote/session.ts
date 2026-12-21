import { findComponentById, record, type DataRecord, type ScreenDocument } from '@w3d/screen-core';
import type { createPageEvents } from '../runtime/events';
import {
    createDemoTransport,
    type DemoConnection,
    type RemoteIdentity,
    type DemoRole
} from './transport';

type PageEvents = ReturnType<typeof createPageEvents>;
interface RuntimePage {
    uid: string;
    events: PageEvents;
    document: ScreenDocument;
}
export interface RemoteSendResult {
    delivered: number;
    accepted?: boolean;
    failed?: string | null;
}
export type RemotePageOptions = RemoteIdentity & {
    pages: () => { id?: string; pageUid: string; pageName: string }[];
    currentPage: () => string;
    navigate: (uid: string) => void;
    send: (payload: DataRecord, signal: AbortSignal) => Promise<RemoteSendResult>;
};

export function demoIdleTimeout(search: URLSearchParams) {
    const ms = Number(search.get('demoIdleTimeoutMs')),
        minutes = Number(search.get('demoIdleTimeoutMinutes') || 60);
    const value =
        Number.isFinite(ms) && ms > 0
            ? ms
            : (Number.isFinite(minutes) && minutes > 0 ? minutes : 60) * 60000;
    return Math.min(86400000, Math.max(60000, Math.round(value)));
}

export function createRemotePageSession(options: RemotePageOptions) {
    const listeners = new Set<() => void>(),
        waiting = new Set<() => void>();
    let page: RuntimePage | undefined,
        role: DemoRole = 'display',
        active = false,
        queue = Promise.resolve(),
        controller = new AbortController();
    let executing: RuntimePage | undefined;
    let state: { connection: DemoConnection; role: DemoRole; error: string; message: string } = {
        connection: 'idle',
        role,
        error: '',
        message: ''
    };
    const publish = (patch: Partial<typeof state>) => {
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
    };
    const cancel = () => {
        controller.abort();
        controller = new AbortController();
        queue = Promise.resolve();
    };
    const transport = createDemoTransport(
        options,
        (connection, error = '') => {
            if (connection === 'released' || connection === 'revoked') cancel();
            publish({ connection, error });
        },
        (message) => {
            const signal = controller.signal;
            queue = queue
                .then(() => receive(message, signal))
                .catch((reason) => {
                    if (!signal.aborted)
                        publish({
                            error: reason instanceof Error ? reason.message : '演示指令执行失败'
                        });
                });
        }
    );
    function waitForPage(uid: string, signal: AbortSignal): Promise<RuntimePage> {
        if (signal.aborted) return Promise.reject(new Error('演示会话已结束'));
        if (page?.uid === uid) return Promise.resolve(page);
        return new Promise((resolve, reject) => {
            const finish = () => {
                clearTimeout(timeout);
                waiting.delete(check);
                signal.removeEventListener('abort', aborted);
            };
            const check = () => {
                if (page?.uid === uid) {
                    finish();
                    resolve(page);
                }
            };
            const aborted = () => {
                finish();
                reject(new Error('演示会话已结束'));
            };
            const timeout = setTimeout(() => {
                finish();
                reject(new Error('目标演示页面未能就绪，请检查页面加载状态'));
            }, 30000);
            waiting.add(check);
            signal.addEventListener('abort', aborted, { once: true });
            check();
        });
    }
    function resolvePage(reference: string) {
        const pages = options.pages(),
            exact = pages.filter((item) => item.pageUid === reference || item.id === reference);
        const matches = exact.length ? exact : pages.filter((item) => item.pageName === reference);
        if (matches.length > 1) throw Error('匹配到多个展示页，请使用明确的页面标识');
        if (!matches.length) throw Error('目标页面不在当前展示页清单中');
        return matches[0];
    }
    async function navigate(reference: string, signal: AbortSignal) {
        const uid = resolvePage(reference).pageUid;
        if (signal.aborted) return;
        if (options.currentPage() !== uid) options.navigate(uid);
        return waitForPage(uid, signal);
    }
    async function receive(message: DataRecord, signal: AbortSignal) {
        if (!active || signal.aborted || role !== 'display') return;
        if (message.type === 'business') {
            const pages = options.pages();
            const params = record(message.params),
                current = pages.findIndex((item) => item.pageUid === options.currentPage());
            const requested = String(
                message.targetPageUid ||
                    params.targetPageUid ||
                    params.pageUid ||
                    params.pageName ||
                    ''
            );
            const target =
                message.command === 'prevPage'
                    ? pages[current - 1]
                    : message.command === 'nextPage'
                      ? pages[current + 1]
                      : message.command === 'switchToPage'
                        ? resolvePage(requested)
                        : undefined;
            if (target) {
                await navigate(target.pageUid, signal);
                if (!signal.aborted) publish({ error: '', message: '已切换至 ' + target.pageName });
            }
        } else if (message.type === 'event') {
            const uid = String(message.targetPageUid || message.pageId || ''),
                id = String(message.targetComponentId || message.componentId || ''),
                trigger = String(message.targetTriggerKey || message.componentAction || '');
            const target = await navigate(uid, signal);
            if (!target || signal.aborted) return;
            const component = findComponentById(target.document, id);
            if (!component || !Object.hasOwn(record(record(component.events).baseEvent), trigger))
                throw Error('目标组件事件不在当前页面中');
            executing = target;
            try {
                await target.events.emit(
                    id,
                    trigger,
                    {
                        type: trigger,
                        componentId: id,
                        source: 'remoteControl',
                        timestamp: Date.now(),
                        originalEvent: message.eventData
                    },
                    signal
                );
            } finally {
                if (executing === target) executing = undefined;
            }
            if (signal.aborted || page !== target) return;
            const result = target.events.getSnapshot();
            if (result.error && result.componentId === id && result.trigger === trigger)
                throw Error(result.error);
            publish({ error: '', message: '已处理远控事件 ' + trigger });
        }
    }
    async function send(
        source: RuntimePage,
        type: 'business' | 'event',
        input: DataRecord,
        event?: DataRecord
    ) {
        if (event?.source === 'remoteControl' || record(input.eventData).source === 'remoteControl')
            return;
        if (!active || page !== source || (options.kind === 'share' && role !== 'control'))
            throw Error('请从当前操作页发送演示指令');
        if (options.kind === 'share' && input.shareCode && input.shareCode !== options.shareCode)
            throw Error('演示指令的分享身份与当前页面不一致');
        if (options.kind === 'project' && input.shareCode) throw Error('分享指令请从分享页面发送');
        const signal = controller.signal;
        try {
            let eventData = input.eventData;
            if (typeof record(record(eventData).component).setCurrentValue === 'function') {
                const snapshot = { ...record(eventData) };
                delete snapshot.component;
                eventData = snapshot;
            }
            const payload =
                type === 'business'
                    ? { command: input.command, params: input.params }
                    : {
                          targetPageUid: input.targetPageUid || input.pageId,
                          targetComponentId: input.targetComponentId || input.componentId,
                          targetTriggerKey: input.targetTriggerKey || input.action,
                          eventData
                      };
            const result = await options.send(
                {
                    ...payload,
                    type,
                    ...(options.kind === 'share'
                        ? {
                              demoSessionId: options.sessionId,
                              demoIdleTimeoutMs: options.idleTimeoutMs
                          }
                        : { projectId: input.projectId || options.projectId }),
                    sourcePageUid: source.uid
                },
                signal
            );
            if (!signal.aborted && page === source)
                publish({
                    error: '',
                    message:
                        result.delivered > 0
                            ? '已送达 ' +
                              result.delivered +
                              (options.kind === 'share' ? ' 个展示端' : ' 个连接端')
                            : options.kind === 'share'
                              ? '演示端未连接或演示会话不一致，请使用配对链接'
                              : '目标工程没有已连接的预览端，请打开目标工程预览'
                });
            return result;
        } catch (reason) {
            if (!signal.aborted && page === source)
                publish({ error: reason instanceof Error ? reason.message : '演示指令发送失败' });
            throw reason;
        }
    }
    return {
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        getSnapshot: () => state,
        attachPage(uid: string, events: PageEvents, document: ScreenDocument, nextRole: DemoRole) {
            const source = { uid, events, document };
            page = source;
            const enabled =
                options.kind === 'project' ||
                nextRole === 'control' ||
                Boolean(record(document.editCanvasConfig.demoMode).enabled);
            if (enabled) {
                if (!active || role !== nextRole) {
                    cancel();
                    role = nextRole;
                    active = true;
                    publish({ role, message: '', error: '' });
                    transport.start(role);
                }
            } else {
                active = false;
                cancel();
                transport.stop();
            }
            waiting.forEach((check) => check());
            return {
                bridge: {
                    isConnected: transport.isConnected,
                    sendBusinessCommand: (input: DataRecord, event?: DataRecord) =>
                        send(source, 'business', input, event),
                    sendEventCommand: (input: DataRecord) => send(source, 'event', input)
                },
                dispose() {
                    if (page === source) {
                        page = undefined;
                        if (executing === source) cancel();
                    }
                }
            };
        },
        retry() {
            if (active) {
                cancel();
                transport.retry();
            }
        },
        stop() {
            active = false;
            cancel();
            transport.stop();
        },
        dispose() {
            active = false;
            cancel();
            transport.stop();
            page = undefined;
            listeners.clear();
            waiting.clear();
        }
    };
}

export type RemotePageSession = ReturnType<typeof createRemotePageSession>;
