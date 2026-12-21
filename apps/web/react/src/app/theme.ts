import { createContext, useContext, useEffect, useState } from 'react';
import { appAccentKey, getLegacyDesignSettings } from '../features/settings/colors/store';

type AppTheme = 'dark' | 'light';
const themeKey = 'mogl.ui.theme';
export const AppThemeContext = createContext<{ theme: AppTheme; toggleTheme(): void }>({ theme: 'dark', toggleTheme: () => {} });
export const useAppTheme = () => useContext(AppThemeContext);

function readStoredTheme(): AppTheme {
    const stored = localStorage.getItem(themeKey);
    if (stored === 'dark' || stored === 'light') return stored;
    const { darkTheme, themeName } = getLegacyDesignSettings();
    if (typeof darkTheme === 'boolean') return darkTheme ? 'dark' : 'light';
    return themeName === 'light' ? 'light' : 'dark';
}

export function useStoredAppTheme() {
    const [theme, setTheme] = useState(readStoredTheme);
    useEffect(() => {
        const changed = (event: StorageEvent) => {
            if (event.storageArea === localStorage && (event.key === themeKey || event.key === appAccentKey || event.key === null)) setTheme(readStoredTheme());
        };
        window.addEventListener('storage', changed);
        return () => window.removeEventListener('storage', changed);
    }, []);
    const toggleTheme = () => {
        const next = theme === 'dark' ? 'light' : 'dark';
        setTheme(next);
        try { localStorage.setItem(themeKey, next); }
        catch { /* 存储受限时仍可切换当前工作区的外观。 */ }
    };
    return { theme, toggleTheme };
}
