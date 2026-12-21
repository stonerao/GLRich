const { Deflate, Zip, ZipPassThrough } = require('fflate');
const { createReadStream, createWriteStream } = require('node:fs');
const { Readable } = require('node:stream');
const { finished } = require('node:stream/promises');
const { once } = require('node:events');
const { setImmediate: yieldToLoop } = require('node:timers/promises');

class ReleasableDeflate extends ZipPassThrough {
    compression = 8;
    // Zip.add 会浅复制输入对象保存到中央目录；共享持有器让已完成条目释放压缩状态。
    state = {};

    constructor(name) {
        super(name);
        this.state.compressor = new Deflate({ level: 6 }, (data, final) => this.ondata(null, data, final));
    }

    process(chunk, final) {
        this.state.compressor.push(chunk, final);
        if (final) this.terminate();
    }

    terminate() {
        this.state.compressor = undefined;
    }
}

function fileSource(filePath, signal) {
    return () => createReadStream(filePath, { highWaterMark: 64 * 1024, signal });
}

async function sourceBytes(source) {
    if (typeof source !== 'function') return source;
    const chunks = [];
    for await (const chunk of source()) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
}

async function writeArchive(destination, files, signal) {
    const output = createWriteStream(destination, { flags: 'wx', signal });
    const completion = finished(output);
    void completion.catch(() => {});
    let blocked = false;
    let failure;
    output.on('error', error => { failure = error; });
    const archive = new Zip((error, data, final) => {
        if (error) {
            failure = error;
            output.destroy(error);
            return;
        }
        blocked = !output.write(data) || blocked;
        if (final) output.end();
    });
    try {
        for (const [name, source] of Object.entries(files)) {
            signal?.throwIfAborted();
            const entry = new ReleasableDeflate(name);
            archive.add(entry);
            const stream = typeof source === 'function' ? source() : Readable.from([source]);
            const abort = () => stream.destroy(new Error('Export canceled'));
            signal?.addEventListener('abort', abort, { once: true });
            try {
                for await (const chunk of stream) {
                    signal?.throwIfAborted();
                    if (failure) throw failure;
                    for (let offset = 0; offset < chunk.byteLength; offset += 64 * 1024) {
                        entry.push(chunk.subarray(offset, offset + 64 * 1024), false);
                        if (failure) throw failure;
                        if (blocked) {
                            await once(output, 'drain');
                            blocked = false;
                        }
                        await yieldToLoop();
                    }
                }
                entry.push(new Uint8Array(), true);
                if (blocked) {
                    await once(output, 'drain');
                    blocked = false;
                }
            } finally {
                signal?.removeEventListener('abort', abort);
                stream.destroy();
                entry.terminate();
            }
        }
        archive.end();
        await completion;
    } catch (error) {
        archive.terminate();
        output.destroy();
        await completion.catch(() => {});
        throw error;
    }
}

module.exports = { fileSource, sourceBytes, writeArchive };
