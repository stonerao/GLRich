import type { ComponentProps } from 'react';
import * as Primitive from '@radix-ui/react-dropdown-menu';
import { ChevronRight } from 'lucide-react';
import { useOverlayAppearance, useOverlayZIndex, usePortalContainer } from '../provider.js';
import { cx } from '../utils.js';

export const Menu = Primitive.Root;
export const MenuTrigger = Primitive.Trigger;
export const MenuSeparator = Primitive.Separator;
export const MenuSub = Primitive.Sub;
export function MenuContent({ className, style, ...props }: ComponentProps<typeof Primitive.Content>) {
    const container = usePortalContainer();
    const zIndex = useOverlayZIndex(), appearance = useOverlayAppearance();
    return <Primitive.Portal container={container}><Primitive.Content sideOffset={4}
        className={cx('mogl-menu', className)} style={{ ...appearance, ...style, zIndex: style?.zIndex ?? zIndex }} {...props} /></Primitive.Portal>;
}
export function MenuItem({ className, danger, ...props }: ComponentProps<typeof Primitive.Item> & { danger?: boolean }) {
    return <Primitive.Item className={cx('mogl-menu-item', className)} data-danger={danger || undefined} {...props} />;
}
export function MenuSubTrigger({ className, children, ...props }: Omit<ComponentProps<typeof Primitive.SubTrigger>, 'asChild'>) {
    return <Primitive.SubTrigger className={cx('mogl-menu-item mogl-menu-subtrigger', className)} {...props}>
        {children}<ChevronRight className="mogl-menu-subindicator" size={14} aria-hidden="true" />
    </Primitive.SubTrigger>;
}
export function MenuSubContent({ className, style, ...props }: ComponentProps<typeof Primitive.SubContent>) {
    const container = usePortalContainer();
    const zIndex = useOverlayZIndex(), appearance = useOverlayAppearance();
    return <Primitive.Portal container={container}><Primitive.SubContent sideOffset={4} collisionPadding={8}
        className={cx('mogl-menu mogl-menu-subcontent', className)} style={{ ...appearance, ...style, zIndex: style?.zIndex ?? zIndex }} {...props} /></Primitive.Portal>;
}
export function MenuCheckboxItem({ className, children, ...props }: ComponentProps<typeof Primitive.CheckboxItem>) {
    return <Primitive.CheckboxItem className={cx('mogl-menu-item', className)} {...props}>
        <span aria-hidden="true" style={{ width: '1em' }}><Primitive.ItemIndicator>✓</Primitive.ItemIndicator></span>{children}
    </Primitive.CheckboxItem>;
}
