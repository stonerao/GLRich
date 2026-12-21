import { useEffect, useRef } from 'react';
import type { ScreenSession } from '@w3d/screen-core';
import { subscribeVChartManager, type VChartThemeManager } from './manager';

export function useVChartTheme(session: ScreenSession, onError: (message: string) => void) {
    const report = useRef(onError); report.current = onError;
    useEffect(() => {
        let manager: VChartThemeManager | undefined;
        const apply = () => {
            const name = String(session.getSnapshot().document.editCanvasConfig.vChartThemeName || 'vScreenVolcanoBlue');
            if (!manager || !manager.themeExist(name) || manager.getCurrentThemeName() === name) return;
            try { manager.setCurrentTheme(name); }
            catch (reason) { report.current(reason instanceof Error ? reason.message : 'VChart 主题应用失败'); }
        };
        const unsubscribeSession = session.subscribe(apply), unsubscribeManager = subscribeVChartManager(current => { manager = current; apply(); });
        return () => { unsubscribeSession(); unsubscribeManager(); };
    }, [session]);
}
