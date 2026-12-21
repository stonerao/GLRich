export type VChartThemeManager = typeof import('@visactor/vchart/esm/theme/theme-manager').ThemeManager;

let managerPromise: Promise<VChartThemeManager> | undefined;
let ready: VChartThemeManager | undefined;
const listeners = new Set<(manager: VChartThemeManager) => void>();

export function subscribeVChartManager(listener: (manager: VChartThemeManager) => void) {
    listeners.add(listener);
    if (ready) listener(ready);
    return () => { listeners.delete(listener); };
}

export function loadVChartThemeManager(): Promise<VChartThemeManager> {
    managerPromise ??= Promise.all([
        import('@visactor/vchart/esm/theme/theme-manager'),
        import('@visactor/vchart/esm/theme/builtin/dark'),
        import('@visactor/vchart-theme/esm/theme-map'),
        import('@visactor/vchart-ve-o-theme/esm/theme-map')
    ]).then(([{ ThemeManager }, { darkTheme }, screen, industry]) => {
        ThemeManager.registerTheme('dark', darkTheme);
        for (const [name, theme] of screen.allThemeMap) ThemeManager.registerTheme(name, theme);
        for (const [name, theme] of industry.allThemeMap) ThemeManager.registerTheme(name, theme);
        ready = ThemeManager;
        listeners.forEach(listener => listener(ThemeManager));
        return ThemeManager;
    }).catch(error => { managerPromise = undefined; throw error; });
    return managerPromise;
}
