import { Button } from '@w3d/ui';
import type { FontResource } from '../../api/fonts';
import { useAssetFontState } from '../../api/assets/provider';

export function FontCard({ font, text, revision, preview, details, remove, retry }: {
    font: FontResource;
    text: string;
    revision: number;
    preview: () => void;
    details: () => void;
    remove: () => void;
    retry: () => void;
}) {
    const state = useAssetFontState(font.id, revision);
    return <article className="font-page-card" data-font-id={font.id}>
        <div className="font-page-card__sample" style={{ fontFamily: state.family, fontWeight: font.fontWeight, fontStyle: font.fontStyle }}>
            {text || font.previewText || '山河锦绣 Aa 0123456789'}
        </div>
        <div className="font-page-card__info">
            <div className="font-page-card__name"><strong>{font.fontName}</strong>{font.isSystem === 1 && <span>系统</span>}</div>
            <p>{font.fontFamily}</p>
            <p>{font.fontWeight} · {font.fontStyle}{font.fontCategory ? ' · ' + font.fontCategory : ''}</p>
            <small>使用 {font.useCount || 0} 次</small>
            {state.error ? <p role="alert">字体预览加载失败 <Button size="sm" variant="ghost" onClick={retry}>重试</Button></p> :
                !state.ready ? <small role="status">正在加载预览…</small> : null}
        </div>
        <div className="font-page-card__actions">
            <Button size="sm" variant="ghost" onClick={preview} aria-label={'预览字体 ' + font.fontName}>预览</Button>
            <Button size="sm" variant="ghost" onClick={details} aria-label={'查看字体详情 ' + font.fontName}>详情</Button>
            {font.isSystem !== 1 && <Button size="sm" variant="ghost" onClick={remove} aria-label={'删除字体 ' + font.fontName}>删除</Button>}
        </div>
    </article>;
}
