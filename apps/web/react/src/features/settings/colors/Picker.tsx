import { useState } from 'react';
import { Palette } from 'lucide-react';
import { Button, ColorSwatchList, Dialog, DialogContent, DialogTrigger, Input, type ColorSwatch } from '@w3d/ui';
import { useAppTheme } from '../../../app/theme';
import { filterThemeColors, recommendedThemeColors, themeColors } from './model';
import { setAppAccent, useAppAccent } from './store';
import './style.css';

function ThemeColorPanel() {
    const selected = useAppAccent(), { theme, toggleTheme } = useAppTheme();
    const [query, setQuery] = useState(''), [limit, setLimit] = useState(50), [error, setError] = useState('');
    const filtered = filterThemeColors(query), visible = filtered.slice(0, limit);
    const choose = (color: ColorSwatch | null) => {
        try { setAppAccent(color); setError(''); }
        catch { setError('主题颜色保存失败，请检查浏览器存储后重试。'); }
    };
    return <>
        <div className="theme-color-tools"><Input aria-label="搜索主题颜色" value={query} placeholder="搜索名称、拼音、HEX 或 RGB" onChange={event => { setQuery(event.target.value); setLimit(50); }} />
            <Button onClick={toggleTheme} aria-pressed={theme === 'light'}>浅色模式</Button><Button onClick={() => choose(null)} disabled={!selected}>恢复 GLRich 默认色</Button></div>
        <div className="theme-color-body"><div className="theme-color-scroll" aria-label="主题颜色目录" tabIndex={0} onScroll={event => {
            const target = event.currentTarget;
            if (target.scrollHeight - target.scrollTop - target.clientHeight <= 200) setLimit(value => Math.min(value + 50, filtered.length));
        }}>
            {!query.trim() && <section><h3>推荐颜色</h3><ColorSwatchList label="推荐主题颜色" colors={recommendedThemeColors} value={selected?.hex} onValueChange={choose} /></section>}
            <section><h3>主题色 <small>{filtered.length} 色</small></h3><ColorSwatchList label="主题色列表" colors={visible} value={selected?.hex} onValueChange={choose} emptyMessage="没有匹配的颜色" />
                {visible.length < filtered.length && <Button className="theme-color-load" onClick={() => setLimit(value => Math.min(value + 50, filtered.length))}>加载更多颜色（{visible.length} / {filtered.length}）</Button>}</section>
        </div><aside className="theme-color-preview" aria-label="当前主题颜色">
            <span className="theme-color-preview-chip" style={{ backgroundColor: selected?.hex ?? 'var(--mogl-accent)' }} />
            <h3>{selected?.name ?? 'GLRich 默认色'}</h3><p>{selected?.pinyin?.toUpperCase() ?? 'GLRICH DESIGN'}</p><code>{selected?.hex ?? (theme === 'light' ? '#087f8c' : '#31c7d5')}</code>
            {selected?.RGB && <small>rgb({selected.RGB.join(', ')})</small>}<p className="muted">界面强调色按当前模式调整明度，保留所选原始色值。</p>
        </aside></div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <footer className="theme-color-footer"><span role="status">已显示 {visible.length} / {filtered.length} 色{!query.trim() && `，完整色表 ${themeColors.length} 色`}</span></footer>
    </>;
}

export function ThemeColorPicker() {
    const selected = useAppAccent();
    return <Dialog><DialogTrigger asChild><Button aria-label="选择主题颜色"><Palette size={16} /><span className="theme-color-trigger-chip" style={{ backgroundColor: selected?.hex ?? 'var(--mogl-accent)' }} />{selected?.name ?? 'GLRich 默认色'}</Button></DialogTrigger>
        <DialogContent className="theme-color-dialog" title="主题颜色选择" description="选择后立即应用并保存在当前浏览器。支持名称、拼音和色值搜索。"><ThemeColorPanel /></DialogContent>
    </Dialog>;
}
