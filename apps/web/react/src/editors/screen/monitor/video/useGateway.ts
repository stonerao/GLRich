import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAccessParameterContext } from '../../data/provider';
import type { VideoChannel } from './model';
import { cameraGateway, cameraGatewayChannel, type GatewayCamera } from './gateway';

export function useCameraGateway(camera: GatewayCamera, value: unknown, enabled: boolean) {
    const config = cameraGateway(value), access = useAccessParameterContext(config.access);
    const direct = !camera.channel.problem && (Boolean(camera.channel.media.url) || camera.channel.media.protocol === 'simulation');
    const needed = enabled && !direct && Boolean(config.code);
    const invalid = needed && (!config.parameter ? '请配置摄像头编号参数' : camera.cameraIndexCode === null ? '该摄像头未配置摄像头编号' : access.error);
    const signature = JSON.stringify([camera.key, camera.signature, camera.channel.media, camera.channel.problem, enabled, config.code, config.parameter, config.urlField, config.protocol, access.parameters, access.error]);
    const lease = useMemo(() => ({}), [signature, access.owner]);
    const latest = useRef({ lease, camera, config, access }); latest.current = { lease, camera, config, access };
    const active = useRef(false), [revision, setRevision] = useState(0);
    const [state, setState] = useState<{ lease: object; revision: number; channel?: VideoChannel; error: string } | null>(null);
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    const resolve = useCallback(async (signal: AbortSignal) => {
        const current = latest.current;
        if (!active.current || current.lease !== lease || signal.aborted) throw Error('摄像头请求已失效');
        if (!current.config.parameter || current.camera.cameraIndexCode === null) throw Error('摄像头编号配置不完整');
        const result = await current.access.loadOptions(current.config.code, { ...current.access.parameters, [current.config.parameter]: current.camera.cameraIndexCode }, signal);
        if (!active.current || latest.current.lease !== lease || signal.aborted) throw Error('摄像头请求已失效');
        return cameraGatewayChannel(current.camera, result.data, current.config.urlField, current.config.protocol);
    }, [lease]);
    useEffect(() => {
        if (!needed || invalid) return;
        const controller = new AbortController();
        void resolve(controller.signal).then(channel => {
            if (!controller.signal.aborted && active.current && latest.current.lease === lease) setState({ lease, revision, channel, error: '' });
        }, reason => {
            if (!controller.signal.aborted && active.current && latest.current.lease === lease) setState({ lease, revision, error: reason instanceof Error ? reason.message : '摄像头地址获取失败' });
        });
        return () => controller.abort();
    }, [lease, revision, needed, invalid, resolve]);
    const current = state?.lease === lease && state.revision === revision ? state : null;
    const renewSource = useCallback(async (signal: AbortSignal) => {
        const channel = await resolve(signal);
        if (!current?.channel || channel.media.protocol !== current.channel.media.protocol) throw Error('摄像头流协议已变化，请关闭后重新打开');
        return channel.media.url;
    }, [resolve, current]);
    return { channel: needed ? current?.channel : camera.channel, loading: Boolean(needed && !invalid && !current), error: invalid || current?.error || '', retryable: Boolean(!invalid && current?.error),
        renewSource: needed && current?.channel ? renewSource : undefined, retry: () => setRevision(value => value + 1) };
}
