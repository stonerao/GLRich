import { useState } from 'react';
import { Button, Dialog, DialogContent, NumericField, Switch } from '@w3d/ui';
import { setSystemSettings, useSystemSettings, type SystemSettings } from './store';
import { ThemeColorPicker } from './colors/Picker';
import './style.css';

export function SystemSettingsDialog({ close }: { close: () => void }) {
    const settings = useSystemSettings(), [error, setError] = useState('');
    const update = (patch: Partial<SystemSettings>) => { try { setSystemSettings(patch); setError(''); } catch { setError('设置保存失败，请检查浏览器存储后重试。'); } };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="system-settings-dialog" title="系统设置" description="设置保存在当前浏览器，修改后立即生效。" onEscapeKeyDown={event => { if (event.target instanceof HTMLElement && event.target.closest('input')) event.preventDefault(); }}>
        <div className="system-settings-fields">
            <div className="system-settings-row"><span><strong>主题颜色</strong><small>选择中国色或推荐色，调整工作区强调色。</small></span><ThemeColorPicker /></div>
            <label className="system-settings-row"><span><strong>菜单折叠</strong><small>工作区菜单折叠时，完全隐藏侧栏。</small></span><Switch aria-label="折叠时隐藏菜单" checked={settings.asideAllCollapsed} onCheckedChange={value => update({ asideAllCollapsed: value })} /></label>
            <label className="system-settings-row"><span><strong>隐藏底部画布工具</strong><small>鼠标移入或键盘聚焦后展开吸附与缩放控制。</small></span><Switch aria-label="自动隐藏工具栏" checked={settings.chartToolsStatusHide} onCheckedChange={value => update({ chartToolsStatusHide: value })} /></label>
            <label className="system-settings-row"><span><strong>移动距离</strong><small>方向键每次移动的画布距离，Shift 为 10 倍。最小 1 px。</small></span><NumericField aria-label="移动距离" min={1} step={1} unit="px" value={settings.chartMoveDistance} onValueCommit={value => { if (value !== null) update({ chartMoveDistance: value }); }} /></label>
            <label className="system-settings-row"><span><strong>吸附距离</strong><small>拖动时距对齐目标的画布距离。最小 10 px，Alt 暂停吸附。</small></span><NumericField aria-label="吸附距离" min={10} step={2} unit="px" value={settings.chartAlignRange} onValueCommit={value => { if (value !== null) update({ chartAlignRange: value }); }} /></label>
        </div>{error && <p className="form-error" role="alert">{error}</p>}<footer className="dialog-actions"><Button onClick={close}>关闭系统设置</Button></footer>
    </DialogContent></Dialog>;
}
