import { useLayoutEffect, useState } from 'react';
import { Button, CommitTextField, FieldRow, IconButton, ValueField } from '@w3d/ui';
import { Eye, EyeOff, Trash2 } from 'lucide-react';
import { record } from '@w3d/screen-core';
import './auth.css';

const modes = [
    { value: 'none', label: '无额外认证' }, { value: 'bearer', label: 'Bearer' },
    { value: 'basic', label: 'Basic' }, { value: 'custom', label: '自定义 Authorization' }
];

function SecretField({ value, label, disabled, change }: { value: unknown; label: string; disabled?: boolean; change: (value: string) => void }) {
    const [shown, setShown] = useState(false);
    useLayoutEffect(() => { setShown(false); }, [value]);
    return <div className="media-auth-secret"><CommitTextField label={label} type={shown ? 'text' : 'password'} value={value} disabled={disabled} onValueCommit={change} />
        <IconButton label={(shown ? '隐藏' : '显示') + label} aria-pressed={shown} size="sm" variant="ghost" disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={() => setShown(current => !current)}>{shown ? <EyeOff size={14} /> : <Eye size={14} />}</IconButton>
    </div>;
}

export function MediaAuthFields({ value, label, headerLabel = label, disabled, change }: {
    value: unknown; label: string; headerLabel?: string; disabled?: boolean; change: (field: string, value: unknown) => void;
}) {
    const auth = record(value), mode = typeof auth.authMode === 'string' ? auth.authMode : 'none', headers = Array.isArray(auth.customHeaders) ? auth.customHeaders : [];
    const name = (suffix: string) => label ? label + ' ' + suffix : suffix;
    const headerName = (suffix: string) => headerLabel ? headerLabel + ' ' + suffix : suffix;
    const field = (key: string, title: string, kind: 'text' | 'password' | 'boolean') => <FieldRow label={title}>{kind === 'password' ? <SecretField label={name(title)} value={auth[key]} disabled={disabled} change={value => change(key, value)} /> : <ValueField definition={{ label: name(title), kind }} value={auth[key]} disabled={disabled} onValueCommit={value => change(key, value)} />}</FieldRow>;
    return <div className="media-auth-fields">
        <FieldRow label="认证方式"><ValueField definition={{ label: name('认证方式'), kind: 'select', options: modes }} value={mode} disabled={disabled} onValueCommit={value => change('authMode', value)} /></FieldRow>
        {(mode === 'bearer' || mode === 'custom') && field('authToken', '认证值', 'password')}
        {mode === 'basic' && <>{field('username', '用户名', 'text')}{field('password', '密码', 'password')}</>}
        {field('withCredentials', '携带跨域 Cookie', 'boolean')}
        <div className="media-auth-headers">{headers.map((header, index) => <div className="media-auth-header" key={index + ':' + String(record(header).key || '')}>
            <CommitTextField label={headerName('请求头名称 ' + (index + 1))} value={record(header).key} disabled={disabled} onValueCommit={value => change('customHeaders', headers.map((item, i) => i === index ? { ...record(item), key: value } : item))} />
            <SecretField label={headerName('请求头值 ' + (index + 1))} value={record(header).value} disabled={disabled} change={value => change('customHeaders', headers.map((item, i) => i === index ? { ...record(item), value } : item))} />
            <IconButton label={headerName('删除请求头 ' + (index + 1))} size="sm" disabled={disabled} onClick={() => change('customHeaders', headers.filter((_, i) => i !== index))}><Trash2 size={13} /></IconButton>
        </div>)}<Button size="sm" disabled={disabled} onClick={() => change('customHeaders', [...headers, { key: '', value: '' }])}>添加请求头</Button></div>
        <p className="muted">自定义请求头用于 HLS／FLV；普通视频文件及原生 HLS 使用签名地址或 Cookie。跨域策略由媒体服务配置。</p>
    </div>;
}
