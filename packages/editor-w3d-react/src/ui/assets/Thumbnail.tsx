import { useEffect, useState } from 'react';
import { Box, Image } from 'lucide-react';
import type { AssetUrlResolver } from '@w3d/engine';

export function ResourceThumbnail({ source = '', category, resolver: input }: { source?: string; category: string; resolver?: unknown }) {
    const resolver = input as AssetUrlResolver | undefined;
    const [state, setState] = useState<{ source: string; resolver: typeof resolver; url?: string; error?: string } | null>(null);
    const managed = Boolean(source && resolver?.isManaged(source)), current = state?.source === source && state.resolver === resolver ? state : null;
    useEffect(() => {
        if (!source || !resolver || !managed) return;
        const child = resolver.fork(); let active = true;
        void child.objectUrl(source).then(url => { if (active) setState({ source, resolver, url }); })
            .catch((reason: unknown) => { if (active) setState({ source, resolver, error: reason instanceof Error ? reason.message : '缩略图加载失败' }); });
        return () => { active = false; child.dispose(); };
    }, [source, resolver, managed]);
    const url = current?.error ? '' : managed ? current?.url : source;
    return url ? <img src={url} alt="" draggable={false} loading="lazy" onError={() => setState({ source, resolver, error: '缩略图加载失败' })} /> : <span title={current?.error} aria-label={current?.error ? '缩略图加载失败' : undefined}>{category === 'model' ? <Box size={25} /> : <Image size={25} />}</span>;
}
