import type { CSSProperties, ReactNode } from 'react';
import { FeedbackProvider, FormDensity, OverlayAppearance, OverlayDepth, UIProvider, createFeedbackService, cx, useOverlayAppearance, useOverlayDepth, useOverlayZIndex, usePortalContainer } from '@w3d/ui';

export function ProviderExample({ children, portalContainer }: { children: ReactNode; portalContainer?: HTMLElement | null }) {
    return <UIProvider portalContainer={portalContainer}>{children}</UIProvider>;
}

export function FeedbackProviderExample({ children }: { children: ReactNode }) {
    return <FeedbackProvider>{children}</FeedbackProvider>;
}

export function CompactFormExample({ children }: { children: ReactNode }) {
    return <FormDensity value="compact"><div data-mogl-form-density="compact">{children}</div></FormDensity>;
}

export function createHostFeedback() { return createFeedbackService(); }

function OverlayContextExample() {
    const appearance = useOverlayAppearance(), depth = useOverlayDepth(), zIndex = useOverlayZIndex(), portal = usePortalContainer();
    return <output className={cx('overlay-example')} style={appearance} data-depth={depth} data-portal={portal ? 'custom' : 'default'} data-z-index={zIndex}>浮层上下文</output>;
}

export function ScopedOverlayExample({ appearance, children }: { appearance: CSSProperties; children: ReactNode }) {
    return <OverlayAppearance value={appearance}><OverlayDepth value={1}><OverlayContextExample />{children}</OverlayDepth></OverlayAppearance>;
}
