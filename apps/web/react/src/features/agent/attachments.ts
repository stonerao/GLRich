import { useEffect, useRef, useState } from 'react';
import { fetchAgentAttachment, uploadAgentAttachment } from '../../api/agent';
import type { UploadAgentAttachmentsMeta } from '../../api/agent/types';

export interface AttachmentItem { owner: string; key: string; file: Pick<File, 'name' | 'size' | 'type' | 'lastModified'>; phase: 'uploading' | 'parsing' | 'ready' | 'failed'; progress: number; attachmentId?: string; error?: string; preview?: string }
const imageExtensions = ['png', 'jpg', 'jpeg', 'webp'];
const extensions = [...imageExtensions, 'pdf', 'docx', 'txt', 'md', 'markdown', 'yaml', 'yml', 'csv', 'json', 'xlsx'];
const extensionOf = (name: string) => name.split('.').at(-1)?.toLowerCase() || '';

export function isAgentImage(file: AttachmentItem['file']) {
    return imageExtensions.includes(extensionOf(file.name));
}

export function clipboardImages(clipboard: DataTransfer): File[] {
    const files = [...clipboard.files].filter(file => file.type.startsWith('image/'));
    const images = files.length ? files : [...clipboard.items]
        .filter(item => item.kind === 'file' && item.type.startsWith('image/'))
        .map(item => item.getAsFile())
        .filter((file): file is File => file !== null);

    return images.map(file => {
        const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.slice('image/'.length);
        if (file.name && (isAgentImage(file) || !imageExtensions.includes(extension))) return file;
        return new File([file], `粘贴图片.${extension}`, { type: file.type, lastModified: file.lastModified });
    });
}
const delay = (signal: AbortSignal) => new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason); }, timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 1000);
    signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
});
export function useAgentAttachments(userId: string, owner: string, recordFiles: (ownerKey: string, hasFiles: boolean) => void, meta: () => Promise<UploadAgentAttachmentsMeta>, report: (error: unknown) => void) {
    const [allItems, setItems] = useState<AttachmentItem[]>([]), current = useRef(allItems); current.current = allItems;
    const items = allItems.filter(item => item.owner === owner);
    const controllers = useRef(new Map<string, AbortController>()), urls = useRef(new Map<string, string>());
    const storageKey = (key: string) => 'mogl.react.agent.files:' + userId + ':' + key;
    const readReady = (key: string): AttachmentItem[] => {
        try { return JSON.parse(localStorage.getItem(storageKey(key)) || '[]'); } catch { return []; }
    };
    const writeReady = (key: string, records: AttachmentItem[]) => {
        if (records.length) localStorage.setItem(storageKey(key), JSON.stringify(records));
        else localStorage.removeItem(storageKey(key));
    };
    useEffect(() => {
        const ready = readReady(owner);
        if (ready.length) {
            recordFiles(owner, true);
            setItems(before => [...before, ...ready.filter(saved => !before.some(item => item.key === saved.key))]);
        }
    }, [owner, userId]);
    const patch = (key: string, value: Partial<AttachmentItem>) => setItems(before => before.map(item => item.key === key ? { ...item, ...value } : item));
    const upload = async (item: AttachmentItem) => {
        if (!(item.file instanceof File)) return;
        const controller = new AbortController(); controllers.current.set(item.key, controller); patch(item.key, { phase: 'uploading', progress: 0, error: undefined });
        try {
            const context = await meta(); controller.signal.throwIfAborted();
            const result = await uploadAgentAttachment(item.file, context, controller.signal, progress => { if (!controller.signal.aborted) patch(item.key, { progress }); }); controller.signal.throwIfAborted();
            let attachment = result.items[0]; if (!attachment) throw new Error('上传响应缺少附件');
            patch(item.key, { phase: 'parsing', attachmentId: attachment.id });
            for (let index = 0; ['PENDING_PARSE', 'PARSING'].includes(attachment.status) && index < 120; index++) { await delay(controller.signal); attachment = await fetchAgentAttachment(attachment.id, controller.signal); controller.signal.throwIfAborted(); }
            if (attachment.status !== 'READY') throw new Error(attachment.parseError === 'NO_EXTRACTABLE_TEXT' ? '未提取到文本，可能是扫描文件' : attachment.parseError || '附件解析尚未完成，请稍后重试');
            const { name, size, type, lastModified } = item.file;
            writeReady(item.owner, [...readReady(item.owner).filter(old => old.key !== item.key), {
                key: item.key, owner: item.owner, file: { name, size, type, lastModified }, phase: 'ready', attachmentId: attachment.id, progress: 100,
            }]);
            patch(item.key, { phase: 'ready', attachmentId: attachment.id });
        } catch (error) { if (!controller.signal.aborted) patch(item.key, { phase: 'failed', error: error instanceof Error ? error.message : '上传失败' }); }
        finally { if (controllers.current.get(item.key) === controller) controllers.current.delete(item.key); }
    };
    const remove = (key: string) => {
        const item = current.current.find(entry => entry.key === key);
        if (item) {
            writeReady(item.owner, readReady(item.owner).filter(entry => entry.key !== key));
            recordFiles(item.owner, current.current.some(entry => entry.owner === item.owner && entry.key !== key));
        }
        controllers.current.get(key)?.abort(); controllers.current.delete(key); const url = urls.current.get(key); if (url) URL.revokeObjectURL(url); urls.current.delete(key); setItems(before => before.filter(item => item.key !== key)); };
    const clear = (draftOwner = owner) => { for (const item of current.current) if (item.owner === draftOwner) remove(item.key);
        recordFiles(draftOwner, false); localStorage.removeItem(storageKey(draftOwner)); };
    useEffect(() => () => { for (const controller of controllers.current.values()) controller.abort(); for (const url of urls.current.values()) URL.revokeObjectURL(url); controllers.current.clear(); urls.current.clear(); }, []);
    return { items, remove, clear, retry: (item: AttachmentItem) => { void upload(item); }, add: (files: File[]) => {
        const queued = current.current.filter(item => item.owner === owner);
        for (const file of files) {
            const image = isAgentImage(file), total = queued.reduce((sum, item) => sum + item.file.size, 0);
            if (!extensions.includes(extensionOf(file.name))) { report(file.name + ' 类型不支持'); continue; }
            if (file.size < 1 || file.size > 10 * 1024 * 1024 || total + file.size > 50 * 1024 * 1024) { report(file.name + ' 大小须在 1B 到 10MB 内，附件合计不超过 50MB'); continue; }
            if (queued.length >= 5 || image && queued.filter(item => isAgentImage(item.file)).length >= 3) { report('最多添加 5 个附件，其中图片最多 3 张'); continue; }
            if (image && queued.reduce((sum, item) => sum + (isAgentImage(item.file) ? item.file.size : 0), file.size) > 15 * 1024 * 1024) { report('图片合计不能超过 15MB'); continue; }
            if (queued.some(item => item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified)) { report(file.name + ' 已添加'); continue; }
            recordFiles(owner, true);
            const key = crypto.randomUUID(), preview = image ? URL.createObjectURL(file) : undefined;
            if (preview) urls.current.set(key, preview);
            const item: AttachmentItem = { owner, key, file, phase: 'uploading', progress: 0, preview }; queued.push(item); setItems(before => [...before, item]); void upload(item);
        }
    } };
}
