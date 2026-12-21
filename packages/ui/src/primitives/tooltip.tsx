import type { ReactNode } from 'react';
import * as Primitive from '@radix-ui/react-tooltip';
import { useOverlayAppearance, useOverlayZIndex, usePortalContainer } from '../provider.js';

export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
    const container = usePortalContainer();
    const zIndex = useOverlayZIndex(4), appearance = useOverlayAppearance();
    return <Primitive.Root><Primitive.Trigger asChild>{children}</Primitive.Trigger>
        <Primitive.Portal container={container}><Primitive.Content className="mogl-tooltip" sideOffset={6} style={{ ...appearance, zIndex }}>
            {content}<Primitive.Arrow className="mogl-tooltip-arrow" />
        </Primitive.Content></Primitive.Portal>
    </Primitive.Root>;
}
