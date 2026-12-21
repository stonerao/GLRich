import { record, type DataRecord } from '@w3d/screen-core';
import { legacyFieldValue } from '@w3d/screen-core/data';
import { cameraVideoProtocol } from './camera-protocol';
import { videoChannels, videoFields, type VideoChannel, type VideoWallOption } from './model';

export interface GatewayCamera { key: string; signature: string; cameraIndexCode: string | number | null; channel: VideoChannel }

export function cameraGateway(value: unknown) {
    const config = record(value), access = record(config.access);
    return { access, code: typeof access.accessCode === 'string' ? access.accessCode.trim() : '',
        parameter: typeof config.parameter === 'string' ? config.parameter.trim() : 'cameraIndexCode',
        urlField: typeof config.urlField === 'string' ? config.urlField.trim() : 'url',
        protocol: typeof config.protocol === 'string' ? config.protocol : 'hls' };
}

export function cameraGatewayChannel(camera: GatewayCamera, value: unknown, urlField: string, format: string) {
    const rows = Array.isArray(value) ? value : [value];
    if (rows.length !== 1) throw Error('摄像头接入必须返回一条视频地址');
    const raw = urlField ? legacyFieldValue(rows[0], urlField) : rows[0];
    if (typeof raw !== 'string' || !raw.trim()) throw Error('摄像头接入未返回有效的视频地址');
    const url = raw.trim(), protocol = cameraVideoProtocol(url, format);
    const row: DataRecord = { ...camera.channel.row, url, protocol };
    const option = { fields: videoFields, playback: camera.channel.media, dataMode: 'bound' } as VideoWallOption;
    const channel = videoChannels([row], option)[0];
    if (channel.problem) throw Error(channel.problem);
    return channel;
}
