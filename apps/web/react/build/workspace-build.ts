import { readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import type { Plugin, ViteDevServer } from 'vite';
import { fileDigest, isWorkspaceOutput, normalize, readTransactions, transactionRoot, waitForBuilds } from '../../../../tooling/build/transaction.cjs';

async function readWorkspaceDigest(file: string) {
    for (let retry = 0; ; retry += 1) {
        try {
            return fileDigest(file);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EBUSY' || retry === 20) throw error;
            // Windows 可能在构建产物释放文件锁之前发出变更通知。
            await setTimeout(50);
        }
    }
}

async function refreshPublishedOutputs(server: ViteDevServer, roots: string[], published: Map<string, string | null>) {
    const changes = new Map<string, string | null>();
    for (const [key, previous] of published) {
        const file = key.slice(key.indexOf(':') + 1);
        if (changes.has(file) || !roots.some(root => file.startsWith(root + '/'))) continue;
        const digest = await readWorkspaceDigest(file);
        if (digest !== previous) changes.set(file, digest);
    }
    // 共享包清空并重建 dist 时，Windows 可能漏报个别文件事件。先一起清除缓存，再走 Vite 的更新流程。
    for (const environment of Object.values(server.environments)) {
        for (const file of changes.keys()) environment.moduleGraph.onFileChange(file);
    }
    for (const [file, digest] of changes) server.watcher.emit(digest === null ? 'unlink' : 'change', file);
}

export function workspaceBuildPlugin(): Plugin {
    const manifests = new Map<string, Record<string, string>>();
    const publishedDigests = new Map<string, string | null>();
    return {
        name: 'workspace-build-publication',
        apply: 'serve',
        enforce: 'pre',
        configureServer(server) {
            let publication = Promise.resolve();
            const root = normalize(transactionRoot) + '/';
            server.watcher.add(transactionRoot);
            server.watcher.on('add', filename => {
                const file = normalize(filename);
                if (!file.startsWith(root) || !file.endsWith('.json.result')) return;
                publication = publication.then(async () => {
                    await waitForBuilds();
                    const transaction = readTransactions().find(item => normalize(item.file) + '.result' === file);
                    if (transaction?.status === 'complete') await refreshPublishedOutputs(server, transaction.roots, publishedDigests);
                }).catch(error => { server.config.logger.error(String(error)); });
            });
            server.middlewares.use((request, _response, next) => {
                if (!request.url?.startsWith(server.config.base)) { next(); return; }
                void waitForBuilds().then(() => publication).then(() => next(), next);
            });
        },
        async resolveId() { await waitForBuilds(); return null; },
        async load(id) {
            await waitForBuilds();
            const source = id.split(/[?#]/, 1)[0];
            if (isWorkspaceOutput(source)) {
                const file = normalize(source);
                const key = this.environment.name + ':' + file;
                if (!publishedDigests.has(key)) publishedDigests.set(key, await readWorkspaceDigest(file));
            }
            return null;
        },
        async hotUpdate(context) {
            const startedAt = Date.now();
            await waitForBuilds();
            if (!isWorkspaceOutput(context.file)) return;
            const file = normalize(context.file);
            const key = this.environment.name + ':' + file;
            if (publishedDigests.has(key)) {
                // 直接构建也会重写内容相同的产物，按已提供给 Vite 的内容判断是否更新。
                const digest = await readWorkspaceDigest(file);
                if (publishedDigests.get(key) === digest) return [];
                publishedDigests.set(key, digest);
                return;
            }
            const transaction = readTransactions().filter(item => item.startedAt <= startedAt &&
                (!item.finishedAt || item.finishedAt >= startedAt) && item.roots.some(root => file.startsWith(root + '/')))
                .sort((a, b) => b.startedAt - a.startedAt)[0];
            if (!transaction || transaction.status !== 'complete') return;
            let before = manifests.get(transaction.id);
            if (!before) { before = JSON.parse(readFileSync(transaction.manifest, 'utf8')) as Record<string, string>; manifests.set(transaction.id, before); }
            // 冷构建会重写内容相同的文件；这些通知不应重建编辑器或丢弃草稿。
            if (Object.hasOwn(before, file) && before[file] === await readWorkspaceDigest(file)) return [];
        }
    };
}
