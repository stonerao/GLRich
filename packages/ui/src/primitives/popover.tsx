import type { ComponentProps } from 'react';
import * as Primitive from '@radix-ui/react-popover';
import { useOverlayAppearance, useOverlayZIndex, usePortalContainer } from '../provider.js';
import { cx } from '../utils.js';

export const Popover = Primitive.Root;
export const PopoverAnchor = Primitive.Anchor;
export function PopoverContent({ className, style, ...props }: ComponentProps<typeof Primitive.Content>) {
    const container = usePortalContainer();
    const zIndex = useOverlayZIndex(), appearance = useOverlayAppearance();
    return <Primitive.Portal container={container}><Primitive.Content sideOffset={6} collisionPadding={12}
        className={cx('mogl-menu', className)} style={{ ...appearance, ...style, zIndex: style?.zIndex ?? zIndex }} {...props} /></Primitive.Portal>;
}
