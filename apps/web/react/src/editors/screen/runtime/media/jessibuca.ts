export type JessibucaPlayer = { on(event: 'play' | 'error' | 'timeout', listener: () => void): void;
    play(url: string): void | Promise<unknown>; destroy(): void | Promise<unknown> };
type DecoderConstructor = new (config: Record<string, unknown>) => JessibucaPlayer;
export const jessibucaBase = import.meta.env.BASE_URL + 'jessibuca/';
let sdk: Promise<DecoderConstructor> | undefined;

export function loadJessibuca() {
    if (sdk) return sdk;
    const global = window as Window & { Jessibuca?: DecoderConstructor; jessibuca?: DecoderConstructor };
    sdk = new Promise<DecoderConstructor>((resolve, reject) => {
        const current = global.Jessibuca ?? global.jessibuca;
        if (current) { resolve(current); return; }
        const tag = document.createElement('script');
        tag.src = jessibucaBase + 'jessibuca.js';
        tag.onload = () => {
            const next = global.Jessibuca ?? global.jessibuca;
            if (next) resolve(next);
            else { tag.remove(); reject(Error('视频解码器未就绪')); }
        };
        tag.onerror = () => { tag.remove(); reject(Error('视频解码器加载失败')); };
        document.head.append(tag);
    }).catch(error => { sdk = undefined; throw error; });
    return sdk;
}
