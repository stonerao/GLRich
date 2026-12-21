import { normalizeExportColors } from './colors';
import { normalizeExportGradients } from './gradients';
import { normalizeExportShadows } from './shadows';
import { inspectFrameMedia, restoreFrameVideos } from './frame-media';

export async function captureEmbeddedFrame(frame: HTMLIFrameElement, checkContent: (root: HTMLElement) => void) {
    let document: Document | null;
    try { document = frame.contentDocument; } catch { document = null; }
    const view = frame.contentWindow, root = document?.documentElement;
    if (!document || !view || !root) throw Error('嵌入网页无法同源读取，请在原网页中导出');
    if (document.readyState !== 'complete' || document.fonts?.status === 'loading') throw Error('嵌入网页尚未加载完成，请稍后重试');
    const width = frame.clientWidth, height = frame.clientHeight, x = view.scrollX, y = view.scrollY, address = document.location.href;
    const requested = frame.getAttribute('src');
    if (!frame.hasAttribute('srcdoc') && requested && address === 'about:blank' && requested !== 'about:blank') throw Error('嵌入网页尚未加载完成，请稍后重试');
    if (!width || !height) throw Error('嵌入网页尺寸无效，无法导出');
    const media = inspectFrameMedia(root, view);
    checkContent(root);
    let changed = false;
    const meaningful = (records: MutationRecord[]) => records.some(record => record.type !== 'childList' ||
        [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType !== 1 || !(node as Element).classList.contains('html2canvas-container')));
    const observer = new MutationObserver(records => { changed ||= meaningful(records); });
    observer.observe(root, { attributes: true, characterData: true, childList: true, subtree: true });
    const current = () => {
        changed ||= meaningful(observer.takeRecords());
        try {
            return !changed && frame.isConnected && frame.contentWindow === view && frame.contentDocument === document && document.location.href === address &&
                frame.clientWidth === width && frame.clientHeight === height && view.scrollX === x && view.scrollY === y;
        } catch { return false; }
    };
    try {
        const { default: html2canvas } = await import('html2canvas');
        const canvas = await html2canvas(root, {
            x, y, width, height, scrollX: x, scrollY: y, windowWidth: width, windowHeight: height,
            scale: 1, backgroundColor: null, useCORS: true, allowTaint: false, logging: false,
            ignoreElements: element => element.tagName === 'IFRAME',
            onclone: async (clonedDocument, cloned) => {
                restoreFrameVideos(media, cloned, view);
                await normalizeExportGradients(clonedDocument, cloned);
                normalizeExportColors(clonedDocument, cloned);
                await normalizeExportShadows(clonedDocument, cloned);
            }
        });
        if (!current()) throw Error('嵌入网页在导出期间发生变化，请重试');
        if (canvas.width !== width || canvas.height !== height) throw Error('嵌入网页截图尺寸不正确，请重试');
        let image: string;
        try { image = canvas.toDataURL('image/png'); }
        catch { throw Error('嵌入网页包含无法读取的跨域资源，请在原网页中导出'); }
        return { image, current, dispose: () => observer.disconnect() };
    } catch (error) { observer.disconnect(); throw error; }
}
