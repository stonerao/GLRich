import { useState } from 'react';
import { Keyboard } from 'lucide-react';
import { Dialog, DialogContent, DialogTrigger, IconButton, Tooltip } from '@w3d/ui';
import { useSystemSettings } from '../../../features/settings/store';
import './style.css';

const shortcuts = [
    { label: '拖拽画布', win: 'Space + 拖拽', mac: 'Space + 拖拽' },
    { label: '移动选中对象', win: '方向键', mac: '方向键' },
    { label: '十倍距离移动', win: 'Ctrl 或 Shift + 方向键', mac: '⌘ 或 ⇧ + 方向键' },
    { label: '锁定选中对象', win: 'Ctrl + L', mac: '⌘ + L' },
    { label: '解锁选中对象', win: 'Ctrl + Shift + L', mac: '⌘ + ⇧ + L' },
    { label: '显示选中对象', win: 'Ctrl + H', mac: '⌘ + H' },
    { label: '隐藏选中对象', win: 'Ctrl + Shift + H', mac: '⌘ + ⇧ + H' },
    { label: '删除选中对象', win: 'Delete 或 Backspace', mac: '⌫ 或 ⌘ + ⌫' },
    { label: '复制', win: 'Ctrl + C', mac: '⌘ + C' },
    { label: '剪切', win: 'Ctrl + X', mac: '⌘ + X' },
    { label: '粘贴', win: 'Ctrl + V', mac: '⌘ + V' },
    { label: '撤销', win: 'Ctrl + Z', mac: '⌘ + Z' },
    { label: '重做', win: 'Ctrl + Shift + Z 或 Ctrl + Y', mac: '⌘ + ⇧ + Z' },
    { label: '多选或移出选区', win: 'Ctrl 或 Shift + 单击', mac: '⌘ 或 ⇧ + 单击' },
    { label: '选择鼠标下的重叠组件', win: 'Ctrl + 右键', mac: '⌘ + 右键' },
    { label: '组合', win: 'Ctrl + G', mac: '⌘ + G' },
    { label: '解组', win: 'Ctrl + Shift + G', mac: '⌘ + ⇧ + G' },
    { label: '保存当前页面', win: 'Ctrl + S', mac: '⌘ + S' },
    { label: '全选', win: 'Ctrl + A', mac: '⌘ + A' },
    { label: '创建副本', win: 'Ctrl + D', mac: '⌘ + D' }
];

export function ShortcutHelp() {
    const [open, setOpen] = useState(false);
    const settings = useSystemSettings();
    return <Dialog open={open} onOpenChange={setOpen}>
        <Tooltip content="快捷键"><DialogTrigger asChild>
            <IconButton label="快捷键" variant="ghost"><Keyboard size={16} /></IconButton>
        </DialogTrigger></Tooltip>
        <DialogContent title="编辑器快捷键" description="编辑操作作用于当前选区，输入框和弹层保留各自的键盘操作。" className="screen-shortcut-help">
            <table>
                <caption className="mogl-visually-hidden">二维编辑器 Windows 与 Mac 快捷键</caption>
                <thead><tr><th scope="col">功能</th><th scope="col">Windows</th><th scope="col">Mac</th></tr></thead>
                <tbody>{shortcuts.map(shortcut => <tr key={shortcut.label}>
                    <th scope="row">{shortcut.label}</th><td><kbd>{shortcut.win}</kbd></td><td><kbd>{shortcut.mac}</kbd></td>
                </tr>)}</tbody>
            </table>
            <p className="screen-shortcut-note">当前移动距离为 {settings.chartMoveDistance} px，组合键按十倍距离移动。拖拽画布前先聚焦画布。</p>
        </DialogContent>
    </Dialog>;
}
