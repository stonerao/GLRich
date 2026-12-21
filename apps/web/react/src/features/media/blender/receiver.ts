import { readToken } from '../../../api/client';
import { modelCapabilities, modelUploadResult, uploadModelResource } from '../../../api/model-resources';
import type { MediaTarget } from '../../../api/media';
import { editorStorageKey, readEditorStorage } from '../../../shared/editor-storage';
import { BlenderBridgeClient } from './bridgeClient';
import { createModelThumbnail } from './thumbnail';
import type { BridgeSnapshot, LibraryTarget, ModelExport } from './types';

interface Session { client: BlenderBridgeClient; target: LibraryTarget; abort: AbortController; attempted: Set<string>; pumping: boolean }
export interface ReceiverState {
    checking: boolean; connected: boolean; busy: boolean; automatic: boolean; error: string; notice: string;
    entries: ModelExport[]; path: string;
}
let releaseQueue = Promise.resolve();
const release = (client: BlenderBridgeClient) => { releaseQueue = releaseQueue.then(() => client.disconnect()).then(() => undefined, () => undefined); };
const message = (reason: unknown) => reason instanceof Error ? reason.message : '模型上传失败，请重试';

function wait(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
        const abort = () => { window.clearTimeout(timer); reject(new DOMException('已取消', 'AbortError')); };
        const timer = window.setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 1000);
        signal.addEventListener('abort', abort, { once: true });
    });
}

export class BlenderReceiver {
    private state: ReceiverState = { checking: false, connected: false, busy: false, automatic: true, error: '', notice: '', entries: [], path: '3D资源/Blender上传' };
    private listeners = new Set<() => void>();
    private current: Session | null = null;
    private pending: AbortController | null = null;
    private pendingClient: BlenderBridgeClient | null = null;
    private epoch = 0;
    private disposed = false;
    private readonly actor = readToken();
    private readonly timer: number;

    constructor(private readonly target: MediaTarget, private readonly ownerGuard: () => void, private readonly imported: () => void) {
        this.timer = window.setInterval(() => {
            if ((this.current || this.pending) && readToken() !== this.actor) { this.disconnect(); this.update({ error: '账号已变化，请重新连接' }); }
        }, 1000);
    }
    getSnapshot = () => this.state;
    subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
    private update(patch: Partial<ReceiverState>) {
        if (this.disposed) return;
        this.state = { ...this.state, ...patch }; this.listeners.forEach(listener => listener());
    }
    private assertOwner(session?: Session) {
        if (this.disposed || readToken() !== this.actor) throw Error('账号或模型库权限已变化，请重新连接');
        this.ownerGuard();
        if (session) { session.abort.signal.throwIfAborted(); if (this.current !== session) throw Error('接收连接已失效，请重新连接'); }
    }
    disconnect = () => {
        this.epoch++; this.pending?.abort(); this.pending = null;
        const pendingClient = this.pendingClient; this.pendingClient = null;
        const current = this.current; this.current = null; current?.abort.abort();
        if (pendingClient) release(pendingClient);
        if (current && current.client !== pendingClient) release(current.client);
        this.update({ connected: false, checking: false, busy: false });
    };
    dispose = () => { window.clearInterval(this.timer); this.listeners.clear(); this.disconnect(); this.disposed = true; };
    setPath = (value: string) => {
        if (this.current || this.pending) { this.disconnect(); this.update({ notice: '分类已变化，请重新连接模型库' }); }
        this.update({ path: value });
    };
    setAutomatic = (value: boolean) => { this.update({ automatic: value }); if (value && this.current) void this.pump(this.current); };

    connect = async (port: number, code: string) => {
        if (this.state.checking || this.state.busy || this.disposed) return;
        this.update({ checking: true, error: '', notice: '' });
        const sequence = this.epoch, controller = new AbortController(); this.pending = controller;
        let client: BlenderBridgeClient | null = null;
        try {
            this.assertOwner();
            if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('端口须为 1024–65535 的整数');
            const access = await modelCapabilities(this.target, controller.signal);
            this.assertOwner(); controller.signal.throwIfAborted();
            if (sequence !== this.epoch) return;
            if (!access.canWrite) throw Error('当前账号没有此模型库的上传权限');
            if (this.current) {
                const session = this.current;
                if (session.target.principalId !== access.principalId || session.target.projectId !== access.projectId || session.target.scope !== access.scope) throw Error('模型库权限或归属已变化，请重新连接');
                const snapshot = await session.client.snapshot(session.abort.signal); this.assertOwner(session); this.applySnapshot(snapshot, session);
                this.update({ notice: '检测成功，已刷新上传队列' }); return;
            }
            await releaseQueue; this.assertOwner(); controller.signal.throwIfAborted();
            if (sequence !== this.epoch) return;
            client = new BlenderBridgeClient(port);
            const version = await client.detect(controller.signal); this.assertOwner(); controller.signal.throwIfAborted();
            const account = `:${client.baseUrl}:${access.principalId}`;
            client.token = readEditorStorage('blenderPairing', account) || '';
            if (!client.token || code.trim()) {
                if (!code.trim()) { this.update({ notice: `检测到插件 v${version}，请填写 Blender 面板中的配对码` }); return; }
                await client.pair(code, controller.signal); this.assertOwner(); controller.signal.throwIfAborted();
                localStorage.setItem(editorStorageKey('blenderPairing', account), client.token);
            }
            const target: LibraryTarget = { origin: window.location.origin, principalId: access.principalId, scope: access.scope,
                projectId: access.projectId, projectName: access.projectName, path: this.state.path.trim() || '3D资源/Blender上传' };
            this.pendingClient = client;
            const snapshot = await client.connect(target, controller.signal);
            this.assertOwner(); controller.signal.throwIfAborted();
            if (sequence !== this.epoch) return;
            const session: Session = { client, target, abort: controller, attempted: new Set(), pumping: false };
            this.pendingClient = null; this.pending = null; this.current = session;
            this.update({ connected: true, notice: `已连接 ${access.projectName} · 插件 v${version}` });
            this.applySnapshot(snapshot, session); void this.stream(session);
        } catch (reason) {
            if (!controller.signal.aborted && sequence === this.epoch && !this.disposed) {
                const error = message(reason); if (this.current) this.disconnect(); this.update({ error });
            }
        } finally {
            if (client && this.pendingClient === client) { this.pendingClient = null; release(client); }
            if (this.pending === controller) this.pending = null;
            if (sequence === this.epoch) this.update({ checking: false });
        }
    };
    private replace(entry: ModelExport) { this.update({ entries: this.state.entries.map(item => item.exportId === entry.exportId ? entry : item) }); }
    private applySnapshot(snapshot: BridgeSnapshot, session: Session) {
        if (this.current !== session) return;
        for (const entry of snapshot.exports) {
            const previous = this.state.entries.find(item => item.exportId === entry.exportId);
            if (entry.job?.phase === 'queued' && previous?.job?.phase === 'error') session.attempted.delete(entry.exportId);
        }
        this.update({ entries: snapshot.exports }); void this.pump(session);
    }
    private async receive(session: Session, original: ModelExport) {
        const signal = session.abort.signal;
        this.assertOwner(session);
        let entry = await session.client.claim(original.exportId, signal); this.assertOwner(session); this.replace(entry);
        try {
            const target = entry.target;
            if (!target || target.origin !== session.target.origin || target.principalId !== session.target.principalId || target.scope !== session.target.scope || target.projectId !== session.target.projectId) throw Error('模型不属于当前连接的账号或模型库');
            const destination: MediaTarget = { scope: target.scope, projectId: target.scope === 'project' ? target.projectId : undefined };
            const access = await modelCapabilities(destination, signal); this.assertOwner(session);
            if (!access.canWrite || access.principalId !== target.principalId || access.scope !== target.scope || access.projectId !== target.projectId) throw Error('账号或模型库权限已变化，请重新连接');
            let result = await modelUploadResult(entry.clientUploadId, signal); this.assertOwner(session);
            while (result.status === 'processing') { await wait(signal); result = await modelUploadResult(entry.clientUploadId, signal); this.assertOwner(session); }
            if (result.status === 'complete' && !result.model) throw Error('该次上传的模型已被删除，请重新导出');
            let model = result.model, warning = '';
            if (!model) {
                entry = await session.client.progress(entry.exportId, { phase: 'uploading' }, signal); this.assertOwner(session); this.replace(entry);
                const file = await session.client.file(entry, signal); this.assertOwner(session);
                if (file.size > access.maxFileSize) throw Error('模型超过上传大小限制，请优化后重新导出');
                let thumbnail: Blob | null = null;
                try {
                    thumbnail = await createModelThumbnail(file, signal);
                    if (thumbnail.size > access.maxThumbnailSize) { thumbnail = null; warning = '缩略图超过大小限制，模型已正常入库'; }
                } catch { warning = '缩略图生成失败，模型已正常入库'; }
                this.assertOwner(session);
                model = await uploadModelResource(destination, file, entry.name, entry.clientUploadId, { path: target.path, metadata: entry.metadata, thumbnail, signal });
                this.assertOwner(session);
            }
            const completed = await session.client.progress(entry.exportId, { phase: 'complete', modelId: model.id, warning }, signal); this.assertOwner(session); this.replace(completed);
            this.update({ notice: `已入库：${entry.name}` });
            try { this.imported(); } catch { this.update({ notice: `模型已入库，请刷新模型列表：${entry.name}` }); }
        } catch (reason) {
            if (this.current !== session || signal.aborted || this.disposed) return;
            const failed = { ...entry, job: { phase: 'error' as const, error: message(reason) } }; this.replace(failed);
            await session.client.progress(entry.exportId, failed.job, signal).catch(() => undefined);
        }
    }
    private async pump(session: Session, manualId?: string) {
        if (session.pumping || this.current !== session) return;
        session.pumping = true; this.update({ busy: true });
        try {
            while (this.current === session) {
                const next = this.state.entries.find(entry => !session.attempted.has(entry.exportId) && (!manualId ? this.state.automatic : entry.exportId === manualId) && (!entry.job || ['queued', 'uploading'].includes(entry.job.phase)));
                if (!next) break;
                session.attempted.add(next.exportId); await this.receive(session, next); if (manualId) break;
            }
        } catch (reason) { if (this.current === session) this.update({ error: message(reason) }); }
        finally { session.pumping = false; if (this.current === session) this.update({ busy: false }); }
    }
    private async stream(session: Session) {
        try { for await (const snapshot of session.client.events(session.abort.signal)) this.applySnapshot(snapshot, session); }
        catch (reason) { if (this.current === session) { const error = message(reason); this.disconnect(); this.update({ error }); } }
    }
    importEntry = (entry: ModelExport) => this.current ? this.pump(this.current, entry.exportId) : Promise.resolve();
    retry = async (entry: ModelExport) => {
        const session = this.current; if (!session || session.pumping) return;
        try {
            this.assertOwner(session); await session.client.retry(entry.exportId, session.abort.signal); this.assertOwner(session);
            session.attempted.delete(entry.exportId); const snapshot = await session.client.snapshot(session.abort.signal); this.assertOwner(session); this.applySnapshot(snapshot, session);
            await this.pump(session, entry.exportId);
        } catch (reason) { if (this.current === session) this.update({ error: message(reason) }); }
    };
    skip = async (entry: ModelExport) => {
        const session = this.current; if (!session || session.pumping) return;
        try {
            this.assertOwner(session); const claimed = await session.client.claim(entry.exportId, session.abort.signal); this.assertOwner(session);
            const ignored = await session.client.progress(claimed.exportId, { phase: 'ignored' }, session.abort.signal); this.assertOwner(session); this.replace(ignored);
        } catch (reason) { if (this.current === session) this.update({ error: message(reason) }); }
    };
}
