import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { FeedbackProvider } from './compositions/feedback.js';

const PortalContext = createContext<HTMLElement | null>(null);
export const usePortalContainer = () => useContext(PortalContext);
const OverlayAppearanceContext = createContext<CSSProperties | undefined>(undefined);
export const useOverlayAppearance = () => useContext(OverlayAppearanceContext);
// 将局部主题变量传递给渲染在共享 Portal 中的浮层。
export function OverlayAppearance({ value, children }: { value: CSSProperties; children: ReactNode }) {
    const inherited = useOverlayAppearance();
    return <OverlayAppearanceContext value={{ ...inherited, ...value }}>{children}</OverlayAppearanceContext>;
}
const OverlayDepthContext = createContext(0);
export const useOverlayDepth = () => useContext(OverlayDepthContext);
export const FormDensity = createContext<'compact' | undefined>(undefined);
export function OverlayDepth({ value, children }: { value: number; children: ReactNode }) {
    return <OverlayDepthContext value={value}>{children}</OverlayDepthContext>;
}
export function useOverlayZIndex(offset = 2) {
    const depth = useOverlayDepth();
    return depth ? `calc(var(--mogl-z-modal) + ${(depth - 1) * 10 + offset})` : undefined;
}

export function UIProvider({ children, portalContainer }: {
    children: ReactNode;
    portalContainer?: HTMLElement | null;
}) {
    return (
        <PortalContext value={portalContainer ?? null}>
            <TooltipPrimitive.Provider delayDuration={400}><FeedbackProvider>{children}</FeedbackProvider></TooltipPrimitive.Provider>
        </PortalContext>
    );
}
