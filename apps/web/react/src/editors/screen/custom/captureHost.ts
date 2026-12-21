type FrameCapture = () => Promise<string>;

const captures = new WeakMap<HTMLIFrameElement, FrameCapture>();

export const customFrameCapture = (frame: HTMLIFrameElement) => captures.get(frame);

export function registerCustomFrameCapture(frame: HTMLIFrameElement, channel: string, available: () => boolean) {
    const pending = new Set<() => void>();
    const capture: FrameCapture = () => new Promise((resolve, reject) => {
        if (!frame.isConnected || !frame.contentWindow || !available()) {
            reject(Error('自定义组件尚未就绪，请稍后重试'));
            return;
        }
        const requestId = crypto.randomUUID();
        const finish = (error?: Error, image?: string) => {
            window.clearTimeout(timer);
            window.removeEventListener('message', receive);
            pending.delete(cancel);
            if (error) reject(error);
            else resolve(image!);
        };
        const receive = (event: MessageEvent) => {
            if (event.source !== frame.contentWindow || event.data?.channel !== channel || event.data?.type !== 'glrich-custom-preview-captured' || event.data?.requestId !== requestId) return;
            if (!available()) finish(Error('自定义组件在导出期间发生变化，请重试'));
            else if (event.data.error) finish(Error('自定义组件截图失败：' + String(event.data.error)));
            else if (typeof event.data.image !== 'string' || !event.data.image.startsWith('data:image/png;base64,')) finish(Error('自定义组件截图无效'));
            else finish(undefined, event.data.image);
        };
        const cancel = () => finish(Error('自定义组件在导出期间已关闭或变化，请重试'));
        const timer = window.setTimeout(() => finish(Error('自定义组件截图超时，请重试')), 15000);
        pending.add(cancel);
        window.addEventListener('message', receive);
        frame.contentWindow.postMessage({ type: 'glrich-custom-capture-preview', channel, requestId }, '*');
    });
    captures.set(frame, capture);
    return () => {
        if (captures.get(frame) === capture) captures.delete(frame);
        for (const cancel of pending) cancel();
    };
}
