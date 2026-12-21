import { useEffect, useState } from 'react';
import { useAssetUrl } from '../../../../api/assets/provider';
import { numberSvgImage } from './svg';

export function NumberSvgImage({
    source,
    color,
    size,
    playing
}: {
    source: string;
    color: string;
    size: number;
    playing: boolean;
}) {
    const asset = useAssetUrl(source),
        key = JSON.stringify([asset.url, color, size, playing]);
    const [state, setState] = useState({ key: '', url: '', error: '' });
    useEffect(() => {
        if (!asset.url) return;
        const controller = new AbortController();
        let objectUrl = '';
        void fetch(asset.url, { signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) throw Error('SVG 读取失败 (' + response.status + ')');
                const file = await response.blob();
                if (controller.signal.aborted) return;
                const svg =
                    file.type.toLowerCase().includes('svg') ||
                    /\.svg(?:[?#]|$)/i.test(source) ||
                    /^data:image\/svg\+xml/i.test(source);
                if (!svg) {
                    setState({ key, url: asset.url, error: '' });
                    return;
                }
                const content = await file.text();
                if (controller.signal.aborted) return;
                // 图片上下文保留 SVG 的填色、描边和滤镜，上传内容不进入页面 DOM。
                objectUrl = URL.createObjectURL(
                    new Blob([numberSvgImage(content, color, size, playing)], {
                        type: 'image/svg+xml'
                    })
                );
                setState({ key, url: objectUrl, error: '' });
            })
            .catch((reason) => {
                if (!controller.signal.aborted)
                    setState({
                        key,
                        url: '',
                        error: reason instanceof Error ? reason.message : 'SVG 读取失败'
                    });
            });
        return () => {
            controller.abort();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [key, source, asset.url, color, size, playing]);
    const current = state.key === key ? state : null,
        error = asset.error || current?.error;
    return error ? (
        <span
            role="img"
            aria-label="图标加载失败"
            title={error}
            className="screen-number-uploaded-error"
        >
            ?
        </span>
    ) : (
        <img
            key={current?.url || key}
            className="screen-number-uploaded-svg"
            src={current?.url || undefined}
            alt=""
            width={size}
            height={size}
            onError={() => setState({ key, url: '', error: 'SVG 图片无法显示' })}
        />
    );
}
