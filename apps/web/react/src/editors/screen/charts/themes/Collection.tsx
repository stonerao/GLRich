import { useEffect, useRef, useState } from 'react';
import { Button, FieldRow, Select } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { CommitInput } from '../Fields';
import { PaletteEditor } from '../SeriesEditor';
import { addThemes, changeTheme, defaultPalette, editThemePalette, listThemes, parseThemeFile, removeThemes, resetThemePalette, systemThemeIds, themePalette } from './model';
import { pagePalette } from './extensions';
import { PagePalette } from './Palette';

interface CollectionProps {
    value: unknown;
    selected: string;
    scope: '页面' | '组件';
    onChange: (value: unknown, selected: string, activate?: boolean) => void;
    pageTheme?: DataRecord;
    pageThemes?: unknown;
    protectedId?: string;
}

export function ThemeCollection(props: CollectionProps) {
    const { value, selected, scope, onChange, pageTheme, pageThemes, protectedId } = props;
    const defaults = scope === '页面' ? pagePalette : defaultPalette;
    const upload = useRef<HTMLInputElement>(null), live = useRef(props), mounted = useRef(false), request = useRef(0);
    const [error, setError] = useState(''), [confirmation, setConfirmation] = useState<'delete' | 'cleanup' | null>(null);
    const [pageChoice, setPageChoice] = useState('');
    live.current = props;
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; request.current++; }; }, []);
    useEffect(() => setConfirmation(null), [selected]);
    const all = listThemes(value), entries = all.filter(item => !systemThemeIds.has(item.id));
    const current = entries.find(item => item.id === selected), choices = listThemes(pageThemes).filter(item => !systemThemeIds.has(item.id));
    const append = (source: DataRecord, name: string) => {
        const theme = { ...structuredClone(source), id: crypto.randomUUID(), name };
        onChange(addThemes(value, [theme]), theme.id, true); setError('');
    };
    const update = (theme: DataRecord) => { if (current) onChange(changeTheme(value, current.key, theme), selected); };
    const confirm = () => {
        const keys = confirmation === 'cleanup' ? all.filter(item => systemThemeIds.has(item.id)).map(item => item.key) : current ? [current.key] : [];
        const next = removeThemes(value, keys), remaining = listThemes(next).filter(item => !systemThemeIds.has(item.id));
        onChange(next, listThemes(next).some(item => item.id === selected) ? selected : remaining[0]?.id || (scope === '页面' ? 'dark' : ''));
        setConfirmation(null);
    };
    return <section aria-label={scope + '自定义主题管理'}>
        <div className="chart-data-actions">
            <Button onClick={() => append({ color: defaults }, scope === '页面' ? '未命名' : '主题 ' + (entries.length + 1))}>创建主题</Button>
            {pageTheme && <Button onClick={() => append(pageTheme, '独立主题 ' + (entries.length + 1))}>从页面复制</Button>}
            <Button onClick={() => upload.current?.click()}>导入主题</Button>
            <Button disabled={!all.length} onClick={() => {
                const url = URL.createObjectURL(new Blob([JSON.stringify(all.map(item => item.theme), null, 2)], { type: 'application/json' }));
                const link = document.createElement('a'); link.href = url; link.download = scope === '页面' ? 'page-themes.json' : 'component-themes.json'; link.click(); URL.revokeObjectURL(url);
            }}>导出主题</Button>
            <Button variant="ghost" disabled={!all.some(item => systemThemeIds.has(item.id))} onClick={() => setConfirmation('cleanup')}>清理系统主题</Button>
        </div>
        <input ref={upload} type="file" accept=".json,application/json" aria-label={'导入' + scope + '主题文件'} className="mogl-visually-hidden" onChange={event => {
            const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
            const ticket = ++request.current;
            void file.text().then(contents => {
                if (!mounted.current || ticket !== request.current) return;
                const imported = parseThemeFile(contents), latest = live.current;
                latest.onChange(addThemes(latest.value, imported), String(imported[0].id), true); setError('');
            }).catch(reason => { if (mounted.current && ticket === request.current) setError(reason instanceof Error ? reason.message : '主题导入失败'); });
        }} />
        {choices.length > 0 && <FieldRow label="页面自定义主题"><Select label="待导入页面主题" value={pageChoice} options={choices.map(item => ({ value: item.id, label: String(item.theme.name || item.id) }))} onValueChange={setPageChoice} />
            <Button disabled={!choices.some(item => item.id === pageChoice)} onClick={() => {
                const choice = choices.find(item => item.id === pageChoice); if (choice) append(choice.theme, String(choice.theme.name || '页面主题') + ' (导入)');
            }}>导入所选页面主题</Button></FieldRow>}
        {entries.length > 0 && <FieldRow label="自定义主题"><Select label={'当前' + scope + '自定义主题'} value={selected} options={[
            ...entries.map(item => ({ value: item.id, label: String(item.theme.name || item.id) })),
            ...(!entries.some(item => item.id === selected) && selected ? [{ value: selected, label: '当前引用 ' + selected }] : [])
        ]} onValueChange={id => onChange(value, id, true)} /></FieldRow>}
        {current && <>
            <FieldRow label="主题名称"><CommitInput label={scope + '主题名称'} value={current.theme.name} maxLength={scope === '页面' ? 8 : undefined} onCommit={name => update({ ...current.theme, name: scope === '页面' ? name.trim() : name })} /></FieldRow>
            <div className="chart-data-actions"><Button onClick={() => update(resetThemePalette(current.theme, defaults.map(() => '#' + Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, '0'))))}>随机配色</Button>
                <Button onClick={() => update(resetThemePalette(current.theme, defaults))}>重置配色</Button><Button variant="danger" disabled={current.id === protectedId} onClick={() => setConfirmation('delete')}>删除当前主题</Button></div>
            {current.id === protectedId && <p className="muted">当前页面已应用此主题。应用其它主题后可删除。</p>}
            {scope === '页面' ? <PagePalette key={current.id} theme={current.theme} onChange={update} /> : <PaletteEditor value={themePalette(current.theme)} onChange={(colors, action) => update(editThemePalette(current.theme, colors, action))} />}
        </>}
        {confirmation && <div role="alert" className="chart-theme-confirm"><p>{confirmation === 'cleanup' ? '清理列表中与系统主题同名的旧条目？其它自定义主题保留。' : '删除当前自定义主题？'}</p>
            <Button variant="danger" onClick={confirm}>确认{confirmation === 'cleanup' ? '清理' : '删除'}</Button><Button onClick={() => setConfirmation(null)}>取消操作</Button></div>}
        {error && <p className="form-error" role="alert">{error}</p>}
    </section>;
}
