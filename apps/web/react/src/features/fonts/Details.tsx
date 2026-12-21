import { useState } from 'react';
import { Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { fetchFont, type FontResource } from '../../api/fonts';
import { useAssetFontState } from '../../api/assets/provider';
import { useResource } from '../data/useResource';
import { copyText } from '../../shared/clipboard';

export function FontDetails({ font, mode, text, guard, close }: {
    font: FontResource;
    mode: 'preview' | 'details';
    text: string;
    guard: () => void;
    close: () => void;
}) {
    const [revision, setRevision] = useState(0), [message, setMessage] = useState('');
    const state = useAssetFontState(mode === 'preview' ? font.id : '', revision);
    const result = useResource(font.id, async signal => {
        guard();
        const value = await fetchFont(font.id, signal);
        guard();
        return value;
    });
    const value = result.data;
    const copy = async (url: string) => {
        try {
            guard();
            await copyText(url);
            guard();
            setMessage('链接已复制');
        } catch (reason) {
            setMessage(reason instanceof Error ? reason.message : '复制链接失败');
        }
    };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent title={mode === 'preview' ? '字体预览' : '字体详情'} description={font.fontName} className="font-page-dialog">
            {result.loading ? <Spinner label="读取字体详情" /> : result.error ? <EmptyState title="字体详情读取失败" description={result.error} action={<Button onClick={result.reload}>重试</Button>} /> : value && <>
                {mode === 'preview' ? <div className="font-page-dialog__sample" style={{ fontFamily: state.family, fontWeight: value.fontWeight, fontStyle: value.fontStyle }}>
                    <p>{text || value.previewText || '山河锦绣'}</p>
                    <p>ABCDEFGHIJKLMNOPQRSTUVWXYZ</p>
                    <p>abcdefghijklmnopqrstuvwxyz 0123456789</p>
                    {state.error ? <p role="alert">预览加载失败 <Button size="sm" onClick={() => setRevision(value => value + 1)}>重试</Button></p> : !state.ready ? <p role="status">正在加载预览…</p> : null}
                </div> : <>
                    <dl className="font-page-details">
                        {[
                            ['字体名称', value.fontName], ['字体族', value.fontFamily], ['字重', value.fontWeight], ['字形', value.fontStyle],
                            ['分类', value.fontCategory], ['标签', value.tags], ['描述', value.description], ['使用次数', String(value.useCount || 0)],
                            ['上传者', value.uploaderName], ['创建时间', value.createTime]
                        ].map(([label, content]) => <div key={label}><dt>{label}</dt><dd>{content || '—'}</dd></div>)}
                    </dl>
                    <div className="font-page-files"><strong>字体文件</strong>{Object.entries(value.urls || {}).length ? Object.entries(value.urls || {}).map(([format, url]) =>
                        <div key={format}><span>{format.toUpperCase()}</span><Button size="sm" variant="ghost" onClick={() => { void copy(url); }}>复制链接</Button></div>
                    ) : <span className="muted">暂无文件链接</span>}</div>
                    {message && <p role="status">{message}</p>}
                </>}
            </>}
        </DialogContent>
    </Dialog>;
}
