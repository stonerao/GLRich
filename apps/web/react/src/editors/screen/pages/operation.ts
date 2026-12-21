import { readToken } from '../../../api/client';

export function createPageOperation() {
    const controller = new AbortController(), identity = readToken();
    const assertActive = () => {
        controller.signal.throwIfAborted();
        if (readToken() !== identity) throw Error('登录身份已变化，请重新打开工程核对页面操作');
    };
    return {
        signal: controller.signal,
        abort: () => controller.abort(),
        async run<T>(request: (signal: AbortSignal) => Promise<T>) {
            assertActive();
            const result = await request(controller.signal);
            assertActive();
            return result;
        }
    };
}

export type PageOperation = ReturnType<typeof createPageOperation>;
