import type { DataRecord } from '@w3d/screen-core';
import { FieldRow, ValueField } from '@w3d/ui';

const messageTypes = [
    { label: '信息', value: 'info' },
    { label: '成功', value: 'success' },
    { label: '警告', value: 'warning' },
    { label: '错误', value: 'error' }
];

export function MessageSettings({ config, disabled, change }: { config: DataRecord; disabled: boolean; change: (patch: DataRecord) => void }) {
    const types = [...messageTypes];
    if (config.type && !types.some(item => item.value === config.type)) {
        types.push({ value: String(config.type), label: String(config.type) + ' · 当前配置' });
    }
    return <section className="blueprint-fields" aria-label="消息提示配置">
        <FieldRow label="消息内容">
            <ValueField definition={{ label: '消息内容', kind: 'text' }} value={config.message ?? ''} disabled={disabled} onValueCommit={message => change({ message })} />
        </FieldRow>
        <FieldRow label="消息类型">
            <ValueField definition={{ label: '消息类型', kind: 'select', options: types }} value={config.type ?? 'info'} disabled={disabled} onValueCommit={type => change({ type })} />
        </FieldRow>
        <FieldRow label="持续时间">
            <ValueField definition={{ label: '持续时间', kind: 'number', min: 0, max: 10000, step: 1, unit: 'ms' }} value={config.duration ?? 3000} disabled={disabled} onValueCommit={duration => change({ duration })} />
        </FieldRow>
        <p className="muted">0 毫秒持续显示，可手动关闭。切页、停用事件或源组件释放时清理该组件的通知，未知消息类型按信息提示展示。</p>
    </section>;
}
