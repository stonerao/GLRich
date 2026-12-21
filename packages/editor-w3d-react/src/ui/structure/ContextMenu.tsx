import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@w3d/ui';

export interface ContextMenuItem { label?: string; action?: string | (() => void); shortcut?: string; icon?: string; disabled?: boolean; divider?: boolean; danger?: boolean }
export function ContextMenu({ visible, x, y, items, onVisibleChange, onSelect, restoreFocus }: {
    visible: boolean; x: number; y: number; items: ContextMenuItem[]; onVisibleChange: (open: boolean) => void; onSelect: (item: ContextMenuItem) => void; restoreFocus?: () => void;
}) {
    return <Menu open={visible} onOpenChange={onVisibleChange}><MenuTrigger asChild><button className="w3dr-context-anchor" tabIndex={-1} aria-label="组件快捷菜单" style={{ left: x, top: y }} /></MenuTrigger>
        <MenuContent aria-label="组件操作" align="start" data-w3d-input-blocking onCloseAutoFocus={event => { event.preventDefault(); restoreFocus?.(); }}>
            {items.map((item, index) => item.divider ? <MenuSeparator key={index} /> : <MenuItem key={index} disabled={item.disabled} danger={item.danger} onSelect={() => { onSelect(item); if (typeof item.action === 'function') item.action(); onVisibleChange(false); }}>
                {item.icon && <span aria-hidden>{item.icon}</span>}<span>{item.label}</span>{item.shortcut && <span className="w3dr-menu-shortcut">{item.shortcut}</span>}
            </MenuItem>)}
        </MenuContent>
    </Menu>;
}
