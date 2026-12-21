export function cameraVideoProtocol(url: unknown, format: unknown): string {
    const address = typeof url === 'string' ? url.trim().toLowerCase() : '';
    const declared = typeof format === 'string' ? format.trim().toLowerCase() : '';
    const gateway = /^(rtsp|rtmp|webrtc):/.exec(address)?.[1];
    if (gateway) return gateway;
    const inferred = /\.m3u8(?:[?#]|$)/.test(address) ? 'hls' : /\.flv(?:[?#]|$)/.test(address) ? 'flv' : /\.(mp4|webm|ogg|ogv)(?:[?#]|$)/.test(address) ? 'file' : '';
    const protocol = !declared || declared === 'auto' ? inferred || 'file' : ['hls', 'm3u8'].includes(declared) && inferred ? inferred : declared;
    if (protocol === 'm3u8') return 'hls';
    if (protocol === 'ws-flv') return 'flv';
    if (['mp4', 'webm', 'ogg', 'ogv'].includes(protocol)) return 'file';
    return protocol;
}
