import { useMemo, useState, type ReactNode } from 'react';
import { Box, Check } from 'lucide-react';
import { findComponent, type ScreenComponent, type ScreenSession, type SharedComponentSummary } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, Input, Spinner } from '@w3d/ui';
import { PageAssetProvider } from '../../../api/assets/provider';
import { subrouteViewportKey } from '../subroutes/model';
import { useAvailableComponents } from './available';
import { libraryItemKey } from './catalog';
import { recordLibraryUse } from './preferences';
import { replaceComponent, replacementKey, replacementLocation } from './replace';
import { filterLibraryItems } from './Controls';
import { LibraryThumbnail } from './Thumbnail';

export function ReplaceComponentDialog({ original, session, disabled, sharedItems, replaceShared, prepare, close, restoreFocus }: {
    original: ScreenComponent; session: ScreenSession; disabled: boolean;
    sharedItems: SharedComponentSummary[];
    replaceShared: (id: string, onError: (message: string) => void) => Promise<boolean>;
    prepare: () => void; close: () => void; restoreFocus: () => void;
}) {
    const { items, custom, create } = useAvailableComponents();
    const [target, setTarget] = useState(''), [error, setError] = useState('');
    const [query, setQuery] = useState(''), [saving, setSaving] = useState(false);
    const originalKey = replacementKey(original);
    const candidates = useMemo(() => items.filter(item => !item.disabled && item.key !== originalKey && item.key !== subrouteViewportKey), [items, originalKey]);
    const groups = useMemo(() => {
        const grouped = new Map<string, typeof candidates>();
        for (const item of filterLibraryItems(candidates, query)) {
            const name = item.categoryName || '其他组件';
            if (!grouped.has(name)) grouped.set(name, []);
            grouped.get(name)!.push(item);
        }
        return [...grouped];
    }, [candidates, query]);
    const shared = sharedItems.filter(item => ('公共组件 ' + item.name).toLowerCase().includes(query.trim().toLowerCase()));
    const selected = candidates.find(item => libraryItemKey(item) === target);
    const selectedShared = shared.find(item => 'shared:' + item.id === target);
    const submit = async () => {
        if (disabled || saving) return;
        try {
            setError('');
            if (selectedShared) {
                replacementLocation(session.getSnapshot().document, original);
                setSaving(true);
                if (!await replaceShared(selectedShared.id, setError)) return;
            } else if (selected) {
                prepare();
                replaceComponent(session, original, create(selected.key, original.id));
                recordLibraryUse(libraryItemKey(selected));
            } else return;
            close();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '替换组件失败');
        } finally { setSaving(false); }
    };
    const card = (key: string, name: string, thumbnail: ReactNode) => <li key={key}>
        <button type="button" className="screen-library-card" aria-label={name} aria-pressed={target === key} disabled={disabled || saving}
            onClick={() => { setTarget(key); setError(''); }}>
            {thumbnail}<span>{name}</span>{target === key && <Check className="screen-replace-check" size={16} aria-hidden="true" />}
        </button>
    </li>;
    return <Dialog open onOpenChange={open => { if (!open && !saving) close(); }}>
        <DialogContent className="screen-replace-dialog" title="替换组件" showClose={!saving}
            description={`替换「${original.chartConfig?.title || originalKey || '组件'}」，保留位置、尺寸和图层。`}
            onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
            <Input aria-label="搜索目标组件" placeholder="搜索组件名称或分类" type="search" value={query} disabled={saving}
                onChange={event => { setQuery(event.target.value); setTarget(''); setError(''); }} />
            <PageAssetProvider><div className="screen-replace-results" role="region" aria-label="目标组件">
                {shared.length > 0 && <section><h3>公共组件（{shared.length}）</h3><ul className="screen-library-list">
                    {shared.map(item => {
                        const previews = (item.previewKeys || []).flatMap(key => {
                            const metadata = items.find(entry => entry.key === key) ?? findComponent(key)?.metadata;
                            return metadata ? [metadata] : [];
                        });
                        return card('shared:' + item.id, item.name, previews.length
                            ? <span className="screen-replace-previews">{previews.map(entry => <LibraryThumbnail key={entry.key} item={entry} />)}</span>
                            : <Box size={26} aria-hidden="true" />);
                    })}
                </ul></section>}
                {groups.map(([name, entries]) => <section key={name}><h3>{name}（{entries.length}）</h3><ul className="screen-library-list">
                    {entries.map(item => card(libraryItemKey(item), item.title, <LibraryThumbnail item={item} />))}
                </ul></section>)}
                {!groups.length && !shared.length && <p className="muted" role="status">没有匹配的组件</p>}
            </div></PageAssetProvider>
            {custom.loading && <Spinner label="读取已发布的自定义组件" />}
            {custom.error && <p className="form-error" role="alert">{custom.error} <Button size="sm" variant="ghost" onClick={custom.reload}>重试</Button></p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="screen-layer-dialog-actions">
                {selectedShared && <small>将保存当前页并建立公共组件引用</small>}
                <Button variant="ghost" disabled={saving} onClick={close}>取消</Button>
                <Button variant="primary" disabled={disabled || saving || !(selected || selectedShared)} onClick={() => { void submit(); }}>{saving ? '正在替换…' : '替换'}</Button>
            </div>
        </DialogContent>
    </Dialog>;
}
