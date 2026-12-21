import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readDocument, record, type ScreenDocument, type ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import { desktopTabs, preparePreviewTab } from '../../../desktop/tabs';
import { previewPageUid, previewSubrouteUid, subrouteHref } from '../subroutes/model';

const storageKey = 'mogl.screen-draft-preview.v1';
// 同一桌面窗口的内嵌标签共享 sessionStorage，需要按预览窗口分开配对。
const previewKey = (tab: Window) => desktopTabs() ? storageKey + ':' + tab.name : storageKey;
const updateType = 'mogl.screen-draft-preview.update';
const channelName = (id: string) => `mogl.screen-draft-preview:${id}`;

interface PreviewLink { id: string; projectId: string; pageUid: string }
interface PreviewConnection {
    link: PreviewLink;
    tab: Window;
    target: URL;
    channel: BroadcastChannel;
    listening: boolean;
    sent?: ScreenDocument;
}

function matchingPreview({ tab, target, link }: PreviewConnection) {
    try {
        const url = new URL(tab.location.href);
        const parent = previewPageUid(url.searchParams, url.pathname), child = previewSubrouteUid(url.searchParams, url.pathname);
        const root = subrouteHref(target.href, parent).pathname;
        return url.origin === target.origin && subrouteHref(url.href, parent).pathname === root &&
            (parent === link.pageUid || child === link.pageUid) && !url.searchParams.get('releaseId');
    } catch { return false; }
}

export function useOpenScreenPreview(projectId: string, pageUid: string, actor: string, session: ScreenSession) {
    const publisher = useRef<{ session: ScreenSession; connect(tab: Window, target: URL): void } | null>(null);
    useLayoutEffect(() => {
        if (!actor || typeof BroadcastChannel === 'undefined') return;
        const connections = new Map<Window, PreviewConnection>();
        let serialized: { document: ScreenDocument; content: string } | undefined;
        const send = (connection: PreviewConnection, requested = false) => {
            if (!connection.listening || connection.tab.closed || readToken() !== actor || !matchingPreview(connection)) return;
            const { document } = session.getSnapshot();
            if (!requested && connection.sent === document) return;
            try {
                if (serialized?.document !== document) serialized = { document, content: session.serialize() };
                // 广播仅用于唤醒，草稿只发给编辑器实际打开的窗口。
                connection.tab.postMessage({ type: updateType, ...connection.link, content: serialized.content }, connection.target.origin);
                connection.sent = document;
            } catch { /* 预览仍可显示从服务端读到的页面。 */ }
        };
        const refresh = () => {
            for (const [tab, connection] of connections) {
                if (tab.closed || readToken() !== actor) { connection.channel.close(); connections.delete(tab); }
                else send(connection);
            }
        };
        const connect = (tab: Window, target: URL) => {
            if (readToken() !== actor || tab.closed) return;
            const link = { id: crypto.randomUUID(), projectId, pageUid };
            let channel: BroadcastChannel | undefined;
            try {
                channel = new BroadcastChannel(channelName(link.id));
                tab.sessionStorage.setItem(previewKey(tab), JSON.stringify(link));
            } catch { channel?.close(); return; }
            const connection: PreviewConnection = { link, tab, target, channel, listening: false };
            channel.onmessage = event => {
                if (event.data !== 'read') return;
                connection.listening = true;
                send(connection, true);
            };
            connections.set(tab, connection);
        };
        publisher.current = { session, connect };
        const unsubscribe = session.subscribe(refresh);
        window.addEventListener('storage', refresh);
        window.addEventListener('focus', refresh);
        return () => {
            publisher.current = null;
            unsubscribe();
            window.removeEventListener('storage', refresh);
            window.removeEventListener('focus', refresh);
            for (const connection of connections.values()) connection.channel.close();
            connections.clear();
        };
    }, [actor, pageUid, projectId, session]);

    return useCallback(async (targetPage: string, prepareSave: () => void | Promise<void>, parentPage?: string) => {
        const preview = preparePreviewTab(document.title + ' · 预览');
        try {
            const base = new URL(import.meta.env.BASE_URL + 'glrich/chart/preview/' + encodeURIComponent(projectId), window.location.href);
            const target = subrouteHref(base.href, parentPage || targetPage, parentPage ? targetPage : '');
            if (targetPage === pageUid) {
                await prepareSave();
                await session.save();
            }
            const source = publisher.current;
            preview.show(target, targetPage === pageUid && source?.session === session ? tab => source.connect(tab, target) : undefined);
        } catch (reason) { preview.cancel(); throw reason; }
    }, [projectId, pageUid, session]);
}

export function useDraftPreviewDocument(saved: ScreenDocument | undefined, projectId: string, pageUid: string, actor: string) {
    const [live, setLive] = useState<{ saved: ScreenDocument; actor: string; document: ScreenDocument } | null>(null);
    useEffect(() => {
        if (!saved || !actor || readToken() !== actor || typeof BroadcastChannel === 'undefined') return;
        let link: PreviewLink;
        let channel: BroadcastChannel;
        try {
            link = JSON.parse(sessionStorage.getItem(previewKey(window)) || '{}');
            if (!link || typeof link.id !== 'string' || !link.id || link.projectId !== projectId || link.pageUid !== pageUid) return;
            channel = new BroadcastChannel(channelName(link.id));
        } catch { return; }
        const content = JSON.stringify(saved);
        const receive = (event: MessageEvent) => {
            if (event.origin !== window.location.origin || readToken() !== actor) return;
            const data = record(event.data);
            if (data.type !== updateType || data.id !== link.id || data.projectId !== projectId || data.pageUid !== pageUid || typeof data.content !== 'string') return;
            try {
                const document = data.content === content ? saved : readDocument(data.content);
                if (document.editCanvasConfig.projectId !== projectId || document.editCanvasConfig.pageUid !== pageUid) return;
                setLive(document === saved ? null : { saved, actor, document });
            } catch { /* 无法解析的消息不替换当前画布。 */ }
        };
        const request = () => { if (readToken() === actor) channel.postMessage('read'); };
        const checkActor = () => { if (readToken() !== actor) setLive(null); };
        window.addEventListener('message', receive);
        window.addEventListener('pageshow', request);
        window.addEventListener('storage', checkActor);
        request();
        return () => {
            window.removeEventListener('message', receive);
            window.removeEventListener('pageshow', request);
            window.removeEventListener('storage', checkActor);
            channel.close();
        };
    }, [actor, pageUid, projectId, saved]);
    return live && live.saved === saved && live.actor === actor ? live.document : saved;
}
