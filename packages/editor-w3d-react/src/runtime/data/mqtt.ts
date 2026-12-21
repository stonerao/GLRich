import type { MqttClient } from 'mqtt';
import type { Config } from '../../core/index.js';
import { sourceTimeout, sourceUrl, type SourceContext } from './request.js';
import { parseSourceMessage, type SourceSample } from './socket.js';

export function connectMqttSource(source: Config, context: SourceContext, emit: (sample: SourceSample) => void) {
    let client: MqttClient | undefined, stopped = false, generation = 0, received = false, timeout: ReturnType<typeof setTimeout> | undefined;
    const clear = () => { clearTimeout(timeout); timeout = undefined; }, error = (message: string) => { if (!stopped) emit({ status: 'source-error', payload: undefined, error: message }); }, watch = () => { clear(); timeout = setTimeout(() => error('MQTT 连接、订阅或首条消息超时'), sourceTimeout(source, context.global)); };
    const stop = () => { if (stopped) return; stopped = true; generation++; clear(); client?.end(!received || !client.connected); client = undefined; };
    emit({ status: 'source-loading', payload: undefined, error: '' });
    try {
        const url = sourceUrl(source, context), topic = String(source.mqttTopic || ''), qos = Number(source.mqttQos || 0);
        if (!url) throw new Error('MQTT Broker 地址不能为空');
        if (!/^wss?:\/\//i.test(url)) throw new Error('浏览器 MQTT 需要 ws/wss Broker 地址');
        if (!topic) throw new Error('MQTT Topic 不能为空');
        if (![0, 1, 2].includes(qos)) throw new Error('MQTT QoS 必须为 0、1 或 2');
        watch();
        void import('mqtt').then(module => {
            if (stopped) return;
            client = module.default.connect(url, { clientId: String(source.mqttClientId || 'w3d_' + crypto.randomUUID().replaceAll('-', '').slice(0, 16)), username: source.mqttUsername ? String(source.mqttUsername) : undefined, password: source.mqttPassword ? String(source.mqttPassword) : undefined, connectTimeout: sourceTimeout(source, context.global), clean: source.mqttClean !== false, resubscribe: false, reconnectPeriod: source.autoReconnect === false ? 0 : Math.max(1000, Number(source.reconnectPeriod) || 3000) });
            client.on('connect', () => {
                if (stopped || !client) return; const owned = ++generation; received = false; watch();
                client.subscribe(topic, { qos: qos as 0 | 1 | 2 }, (reason, grants) => {
                    if (stopped || generation !== owned) return;
                    if (reason || grants?.some(grant => Number(grant.qos) === 128)) { clear(); error(reason?.message || 'MQTT 订阅被 Broker 拒绝'); return; }
                    if (!source.mqttWaitForMessage) clear();
                    if (!received) emit({ status: 'source-waiting', payload: undefined, error: '' });
                });
            });
            client.on('message', (_topic, payload) => {
                if (stopped) return; received = true; clear(); const value = parseSourceMessage(payload.toString());
                // 先提交协议确认；已收消息的连接有序关闭，让浏览器发完 QoS 确认包。
                queueMicrotask(() => { if (!stopped) emit({ status: 'ready', payload: value, error: '' }); });
            });
            client.on('reconnect', () => { if (stopped) return; generation++; received = false; watch(); emit({ status: 'source-loading', payload: undefined, error: '' }); });
            client.on('error', reason => { if (stopped) return; clear(); error(reason.message || 'MQTT 连接失败'); });
            client.on('close', () => { if (stopped) return; generation++; clear(); error('MQTT 连接已断开'); });
            client.on('offline', () => error('MQTT Broker 离线'));
        }).catch(reason => { if (!stopped) { clear(); error(reason instanceof Error ? reason.message : '加载 MQTT 连接失败'); } });
    } catch (reason) { clear(); error(reason instanceof Error ? reason.message : 'MQTT 配置无效'); }
    return stop;
}
