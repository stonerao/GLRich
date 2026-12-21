import { useCallback, useEffect, type RefObject } from 'react';

const accentTokens = ['--mogl-accent', '--mogl-accent-ink', '--mogl-accent-subtle'] as const;

export function useCustomFrameTheme(iframe: RefObject<HTMLIFrameElement | null>, channel?: string) {
    const post = useCallback(() => {
        const element = iframe.current;
        if (!element || !channel) return;
        const host = element.closest('[data-mogl-theme]'), styles = getComputedStyle(element);
        const accent = Object.fromEntries(accentTokens.map(token => [token, styles.getPropertyValue(token).trim()]));
        element.contentWindow?.postMessage({ type: 'glrich-custom-theme', channel, theme: host?.getAttribute('data-mogl-theme') === 'light' ? 'light' : 'dark', accent }, '*');
    }, [iframe, channel]);
    useEffect(() => {
        const host = iframe.current?.closest('[data-mogl-theme]');
        if (!host || !channel) return;
        const observer = new MutationObserver(post); observer.observe(host, { attributes: true, attributeFilter: ['data-mogl-theme', 'style'] }); post();
        return () => observer.disconnect();
    }, [iframe, channel, post]);
    return post;
}
