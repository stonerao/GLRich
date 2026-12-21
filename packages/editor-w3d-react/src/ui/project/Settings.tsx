import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Input } from '@w3d/ui';
import { projectSettings, type W3DSession } from '../../core/index.js';

export function ProjectSettingsDialog({ session, eventsEnabled, onEventsChange, onClose, returnFocus }: { session: W3DSession; eventsEnabled: boolean; onEventsChange(enabled: boolean): void; onClose(): void; returnFocus?: HTMLElement | null }) {
    const [baseline] = useState(() => projectSettings(session.getSnapshot().document)), [form, setForm] = useState(baseline), [interactive, setInteractive] = useState(eventsEnabled), [error, setError] = useState('');
    const save = () => {
        try { session.execute({ type: 'update_project_settings', settings: form, expected: baseline }); onEventsChange(interactive); onClose(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '保存设置失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="项目设置" description="设置工程名称、数据接口前缀和三维运行选项。" className="w3dr-project-settings" onCloseAutoFocus={event => { if (returnFocus?.isConnected) { event.preventDefault(); returnFocus.focus(); } }}>
        <FieldRow label="项目名称"><Input aria-label="项目设置名称" value={form.name} placeholder="请输入项目名称" onChange={event => setForm({ ...form, name: event.target.value })} /></FieldRow>
        <FieldRow label="API 基础 URL 前缀"><Input aria-label="项目 API 基础 URL 前缀" value={form.apiBaseUrl} placeholder="http://localhost:3000/" onChange={event => setForm({ ...form, apiBaseUrl: event.target.value })} /></FieldRow>
        <p className="w3dr-property-message">数据接入使用相对路径时，会拼接此前缀。</p>
        <label className="w3dr-project-setting-toggle"><Checkbox checked={interactive} onCheckedChange={value => setInteractive(value === true)} />启用场景交互事件</label>
        <p className="w3dr-property-message">启用三维场景内的点击、悬停等交互事件。</p>
        <label className="w3dr-project-setting-toggle"><Checkbox checked={form.indexedDB.enabled} onCheckedChange={value => setForm({ ...form, indexedDB: { ...form.indexedDB, enabled: value === true } })} />发布后启用模型 IndexedDB 缓存</label>
        <label className="w3dr-project-setting-toggle"><Checkbox disabled={!form.indexedDB.enabled} checked={form.indexedDB.debug} onCheckedChange={value => setForm({ ...form, indexedDB: { ...form.indexedDB, debug: value === true } })} />输出缓存调试日志</label>
        <p className="w3dr-property-message">缓存仅用于线上发布版本，编辑器和草稿预览不读写模型缓存。</p>
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" onClick={save}>保存设置</Button></div>
    </DialogContent></Dialog>;
}
