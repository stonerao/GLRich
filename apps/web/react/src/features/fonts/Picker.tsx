import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogContent, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { fetchFonts, type FontResource } from '../../api/fonts';
import { PageAssetProvider, useAssetFontState } from '../../api/assets/provider';
import { assetIdentityChanged, useAssetOwner } from '../../api/assets/owner';
import { useResource } from '../data/useResource';
import { FontManage } from './Manage';
import { fontCategories } from './files';
import './styles.css';

function FontItem({
    font,
    selected,
    text,
    revision,
    choose,
    remove,
    retry
}: {
    font: FontResource;
    selected: boolean;
    text: string;
    revision: number;
    choose: () => void;
    remove: () => void;
    retry: () => void;
}) {
    const state = useAssetFontState(font.id, revision);
    return (
        <article className="font-resource-row" data-font-id={font.id}>
            <button
                type="button"
                className="font-resource-choice"
                aria-pressed={selected}
                aria-label={'选择字体 ' + font.fontName}
                onClick={choose}
            >
                <span
                    className="font-resource-preview"
                    style={{
                        fontFamily: state.family,
                        fontWeight: font.fontWeight,
                        fontStyle: font.fontStyle
                    }}
                >
                    {text || font.previewText || '信息清晰，决策有据 Aa 0123456789'}
                </span>
                <strong>{font.fontName}</strong>
                <small>
                    {font.fontFamily} · {font.fontWeight} · {font.fontStyle}
                    {font.isSystem === 1 ? ' · 系统' : ''}
                </small>
            </button>
            <div className="font-resource-status">
                {state.error ? (
                    <>
                        <p role="alert">{state.error}</p>
                        <Button size="sm" onClick={retry}>
                            重试字体加载
                        </Button>
                    </>
                ) : !state.ready ? (
                    <span role="status">正在加载字体…</span>
                ) : (
                    <span className="muted">字体已就绪</span>
                )}
                {font.isSystem !== 1 && (
                    <Button
                        size="sm"
                        variant="ghost"
                        onClick={remove}
                        aria-label={'删除字体 ' + font.fontName}
                    >
                        删除
                    </Button>
                )}
            </div>
        </article>
    );
}
function FontConfirmation({
    selected,
    revision,
    choose
}: {
    selected: FontResource | null;
    revision: number;
    choose: () => void;
}) {
    const state = useAssetFontState(selected?.id || '', revision);
    return (
        <Button
            variant="primary"
            disabled={!selected || !state.ready || Boolean(state.error)}
            onClick={choose}
        >
            确认字体
        </Button>
    );
}
function FontLibrary({
    close,
    onChoose
}: {
    close: () => void;
    onChoose: (font: FontResource) => boolean | void;
}) {
    const identity = useAssetOwner(), [notice, setNotice] = useState('');
    const [category, setCategory] = useState('all'),
        [query, setQuery] = useState(''),
        [keyword, setKeyword] = useState(''),
        [page, setPage] = useState(1),
        [size, setSize] = useState(20),
        [preview, setPreview] = useState(''),
        [selected, setSelected] = useState<FontResource | null>(null),
        [operation, setOperation] = useState<FontResource | 'upload' | null>(null),
        [revisions, setRevisions] = useState<Record<string, number>>({});
    const params = {
            category: category === 'all' ? undefined : category,
            keyword,
            current: page,
            size
        },
        result = useResource(JSON.stringify(params), async (signal) => {
            identity.check();
            const value = await fetchFonts(params, signal);
            identity.check();
            return value;
        }, identity.valid);
    const changed = (removed?: string) => {
        if (removed === selected?.id) setSelected(null);
        if (removed && result.data?.records.length === 1 && page > 1) setPage(page - 1);
        else result.reload();
    };
    return (
        <PageAssetProvider>
            <Dialog
                open
                onOpenChange={(open) => {
                    if (!open && (!operation || !identity.valid)) close();
                }}
            >
                <DialogContent
                    title="字体资源"
                    description="预览并选择字体，保留当前文字的字号、粗细和倾斜。"
                    className="font-library-dialog"
                >
                    {!identity.valid ? <><p role="alert">{assetIdentityChanged}</p><Button onClick={close}>关闭</Button></> : <>
                    <form
                        className="font-library-tools"
                        onSubmit={(event) => {
                            event.preventDefault();
                            setKeyword(query.trim());
                            setPage(1);
                            result.reload();
                        }}
                    >
                        <Select
                            label="字体分类"
                            value={category}
                            options={fontCategories}
                            onValueChange={(value) => {
                                setCategory(value);
                                setPage(1);
                            }}
                        />
                        <Input
                            aria-label="搜索字体"
                            placeholder="搜索字体名称"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                        />
                        <Button type="submit">搜索</Button>
                        <Button onClick={() => setOperation('upload')}>上传字体</Button>
                    </form>
                    <Input
                        aria-label="字体预览文字"
                        placeholder="输入文字预览字体"
                        value={preview}
                        onChange={(event) => setPreview(event.target.value)}
                    />
                    {notice && <p role="alert">{notice}</p>}
                    {result.error ? (
                        <div role="alert">
                            {result.error}
                            <Button size="sm" onClick={result.reload}>
                                重试字体列表
                            </Button>
                        </div>
                    ) : result.loading ? (
                        <div className="font-library-loading">
                            <Spinner label="读取字体" />
                        </div>
                    ) : !result.data?.records.length ? (
                        <EmptyState
                            title="没有匹配的字体"
                            action={
                                <Button onClick={() => setOperation('upload')}>上传字体</Button>
                            }
                        />
                    ) : (
                        <div className="font-resource-list">
                            {result.data.records.map((font) => (
                                <FontItem
                                    key={font.id}
                                    font={font}
                                    selected={selected?.id === font.id}
                                    text={preview}
                                    revision={revisions[font.id] || 0}
                                    choose={() => setSelected(font)}
                                    remove={() => setOperation(font)}
                                    retry={() =>
                                        setRevisions((previous) => ({
                                            ...previous,
                                            [font.id]: (previous[font.id] || 0) + 1
                                        }))
                                    }
                                />
                            ))}
                        </div>
                    )}
                    <div className="font-library-footer">
                        <span>{selected ? '已选择：' + selected.fontName : '选择一个字体'}</span>
                        <Select
                            label="每页字体数"
                            value={String(size)}
                            options={[10, 20, 30, 50].map((value) => ({
                                value: String(value),
                                label: value + ' / 页'
                            }))}
                            onValueChange={(value) => {
                                setSize(Number(value));
                                setPage(1);
                            }}
                        />
                        <Button
                            size="sm"
                            disabled={page <= 1 || result.loading}
                            onClick={() => setPage(page - 1)}
                        >
                            上一页字体
                        </Button>
                        <span>
                            {page} / {result.data?.pages || 1} · {result.data?.total || 0} 项
                        </span>
                        <Button
                            size="sm"
                            disabled={!result.data || page >= result.data.pages || result.loading}
                            onClick={() => setPage(page + 1)}
                        >
                            下一页字体
                        </Button>
                        <Button onClick={close}>取消</Button>
                        <FontConfirmation
                            selected={selected}
                            revision={selected ? revisions[selected.id] || 0 : 0}
                            choose={() => {
                                try { identity.check(); if (selected && onChoose(selected) !== false) close(); }
                                catch (reason) { setNotice(reason instanceof Error ? reason.message : '选择字体失败'); }
                            }}
                        />
                    </div>
                    {operation && (
                        <FontManage
                            target={operation}
                            changed={changed}
                            guard={identity.check}
                            close={() => setOperation(null)}
                        />
                    )}
                    </>}
                </DialogContent>
            </Dialog>
        </PageAssetProvider>
    );
}
export function FontPicker({
    onChoose,
    disabled
}: {
    onChoose: (font: FontResource) => boolean | void;
    disabled?: boolean;
}) {
    const [open, setOpen] = useState(false),
        selection = useRef(onChoose);
    useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
    return (
        <>
            <Button
                disabled={disabled}
                onClick={() => {
                    selection.current = onChoose;
                    setOpen(true);
                }}
            >
                选择字体资源
            </Button>
            {open && !disabled && (
                <FontLibrary
                    close={() => setOpen(false)}
                    onChoose={(font) => selection.current(font)}
                />
            )}
        </>
    );
}
