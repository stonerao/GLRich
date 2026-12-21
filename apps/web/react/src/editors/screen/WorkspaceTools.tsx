import type { ReactNode } from 'react';
import { ClipboardPaste, Grid2X2, Magnet, Plus, Redo2, Settings2, Undo2 } from 'lucide-react';
import type { ScreenSession, ScreenSnapshot } from '@w3d/screen-core';
import { IconButton, Menu, MenuContent, MenuTrigger, Tooltip } from '@w3d/ui';
import { ClipboardMenuItems } from './SelectionActions';
import type { ScreenCommands } from './useScreenCommands';

export function WorkspaceEditActions({ session, snapshot, commands, disabled, onAdd }: {
    session: ScreenSession; snapshot: ScreenSnapshot; commands: ScreenCommands; disabled: boolean; onAdd: () => void;
}) {
    return <div className="screen-edit-actions" role="group" aria-label="编辑操作">
        <Tooltip content="撤销 Ctrl+Z"><IconButton label="撤销" variant="ghost" disabled={disabled || !snapshot.canUndo}
            onClick={() => commands.run(session.undo)}><Undo2 size={16} /></IconButton></Tooltip>
        <Tooltip content="重做 Ctrl+Shift+Z"><IconButton label="重做" variant="ghost" disabled={disabled || !snapshot.canRedo}
            onClick={() => commands.run(session.redo)}><Redo2 size={16} /></IconButton></Tooltip>
        <Menu><MenuTrigger asChild><IconButton label="剪贴板" variant="ghost" disabled={disabled || !commands.canPaste}><ClipboardPaste size={16} /></IconButton></MenuTrigger>
            <MenuContent align="start" className="screen-selection-menu"><ClipboardMenuItems commands={commands} disabled={disabled} /></MenuContent>
        </Menu>
        <Tooltip content="添加柱状图"><IconButton label="添加柱状图" variant="ghost" disabled={disabled} onClick={onAdd}><Plus size={16} /></IconButton></Tooltip>
    </div>;
}

export function CanvasViewDock({ autoHide, snap, grid, onSnapToggle, onGridToggle, children }: {
    autoHide: boolean; snap: boolean; grid: boolean; onSnapToggle: () => void; onGridToggle: () => void; children: ReactNode;
}) {
    return <div className="screen-canvas-dock" data-auto-hide={autoHide || undefined}>
        {autoHide && <IconButton label="展开画布工具"><Settings2 size={16} /></IconButton>}
        <div className="screen-canvas-dock-tools" role="group" aria-label="画布工具">
            <div className="screen-snap-actions" role="group" aria-label="吸附设置">
                <Tooltip content="智能吸附"><IconButton label="智能吸附" aria-pressed={snap} variant="ghost"
                    onClick={onSnapToggle}><Magnet size={16} /></IconButton></Tooltip>
                <Tooltip content="网格吸附"><IconButton label="网格吸附" aria-pressed={grid} variant="ghost"
                    onClick={onGridToggle}><Grid2X2 size={16} /></IconButton></Tooltip>
            </div>
            {children}
        </div>
    </div>;
}
