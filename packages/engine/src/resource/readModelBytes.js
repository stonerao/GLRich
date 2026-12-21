const UPDATE_INTERVAL = 200;
const SPEED_WINDOW = 2000;

/** 首字节、末字节立即报告，其余每秒最多五次。速度以最近两秒内实际读到的字节计算。 */
export function modelProgress(onProgress, phase) {
    const samples = [];
    let previous;
    return (loaded, total, force = false) => {
        if (!onProgress) return;
        const now = performance.now();
        const known = Number.isSafeInteger(total) && total > 0 && loaded <= total;
        if (previous && loaded === previous.loaded && (known ? total : undefined) === previous.total) return previous;
        if (!force && previous?.loaded && now - samples.at(-1).time < UPDATE_INTERVAL) return previous;
        const transfer = { phase, loaded };
        if (known) transfer.total = total;
        while (samples.length > 1 && samples[1].time <= now - SPEED_WINDOW) samples.shift();
        const start = samples[0];
        if (start && now - start.time >= UPDATE_INTERVAL) {
            transfer.bytesPerSecond = Math.round((loaded - start.loaded) * 1000 / (now - start.time));
        }
        samples.push({ time: now, loaded });
        previous = transfer;
        // 解析完成前保留 1，未知长度不推算百分比。
        onProgress(known ? Math.min(0.99, loaded / total) : 0, transfer);
        return transfer;
    };
}

function responseLength(response) {
    // fetch 流已解压，Content-Length 此时描述的却是传输前的压缩包大小。
    const encoding = response.headers.get('content-encoding');
    const length = Number(response.headers.get('content-length'));
    return (!encoding || encoding === 'identity') && Number.isSafeInteger(length) && length > 0 ? length : undefined;
}

/** 外部贴图和二进制依赖直接流入 Blob，避免先分配一个同样大的 ArrayBuffer。 */
export async function readModelBlob(response, onProgress, signal) {
    const total = responseLength(response);
    let loaded = 0;
    onProgress(0, total);
    let source = response;
    if (response.body) {
        const stream = response.body.pipeThrough(new globalThis.TransformStream({
            transform(chunk, controller) {
                loaded += chunk.byteLength;
                onProgress(loaded, total);
                controller.enqueue(chunk);
            }
        }), { signal });
        source = new globalThis.Response(stream, { headers: response.headers });
    }
    const blob = await source.blob();
    if (blob.size !== loaded) onProgress(blob.size, total);
    return blob;
}

function resize(bytes, length, loaded) {
    if (bytes.buffer.transfer) return new Uint8Array(bytes.buffer.transfer(length));
    const next = new Uint8Array(length);
    next.set(bytes.subarray(0, loaded));
    return next;
}

/**
 * 读取已授权的模型响应。
 * @param {Response} response
 * @param {Function} [onProgress] (progress, transfer)
 * @param {AbortSignal} [signal]
 * @returns {Promise<ArrayBuffer>}
 */
export async function readModelBytes(response, onProgress, signal) {
    signal?.throwIfAborted();
    const total = responseLength(response);
    const phase = response.headers.get('x-glrich-model-cache') === 'hit' ? 'cache' : 'download';
    const report = modelProgress(onProgress, phase);
    report(0, total);
    if (!response.body?.getReader) {
        const buffer = await response.arrayBuffer();
        signal?.throwIfAborted();
        report(buffer.byteLength, total, true);
        return buffer;
    }

    const reader = response.body.getReader();
    const cancel = () => { void reader.cancel(signal.reason).catch(() => {}); };
    signal?.addEventListener('abort', cancel, { once: true });
    try {
        // 已知长度只分配一次。分块传输时扩展同一缓冲区，不保留每个网络块再拼接。
        let bytes = new Uint8Array(total || 0);
        let loaded = 0;
        for (;;) {
            signal?.throwIfAborted();
            const { done, value } = await reader.read();
            signal?.throwIfAborted();
            if (done) break;
            const end = loaded + value.byteLength;
            if (end > bytes.length) {
                bytes = resize(bytes, Math.max(end, Math.ceil(bytes.length * 1.5)), loaded);
            }
            bytes.set(value, loaded);
            loaded = end;
            report(loaded, total);
        }
        if (total && loaded < total) throw new Error('模型下载不完整，已接收 ' + loaded + ' / ' + total + ' 字节');
        report(loaded, total, true);
        return loaded === bytes.length ? bytes.buffer : resize(bytes, loaded, loaded).buffer;
    } catch (error) {
        void reader.cancel(error).catch(() => {});
        throw error;
    } finally {
        signal?.removeEventListener('abort', cancel);
        reader.releaseLock();
    }
}
