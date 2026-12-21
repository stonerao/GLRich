import { useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { findComponent, record } from '@w3d/screen-core';
import { resolveComponentIcon } from './icons';
import { isLibraryCombination, type LibraryItem } from './catalog';
import { useAssetUrl } from '../../../api/assets/provider';

const images = import.meta.glob<string>('./thumbnails/**/*.png', { eager: true, import: 'default' });
const imageEntries = Object.entries(images);

function bundledThumbnail(image: string, item: LibraryItem) {
    if (!isLibraryCombination(item) && item.package === 'Basics' && item.category === 'Layout') {
        const preview = images[`./thumbnails/layout/${item.key}.png`];
        if (preview) return preview;
    }
    const file = image.split('/').pop();
    if (!file) return '';
    if (image.includes('/')) {
        const explicit = imageEntries.find(([path]) => path.endsWith('/' + image));
        if (explicit) return explicit[1];
    }
    if (!isLibraryCombination(item)) {
        const implementation = findComponent(item.key)?.implementation || (typeof item.redirectComponent === 'string' ? item.redirectComponent : item.package);
        const folder = implementation.split('/')[0].toLowerCase();
        const preferred = images[`./thumbnails/${folder}/${file}`];
        if (preferred) return preferred;
    }
    return imageEntries.find(([path]) => path.split('/').pop() === file)?.[1] || '';
}

export function LibraryThumbnail({ item }: { item: LibraryItem }) {
    const image = isLibraryCombination(item) ? item.combination.previewImage || '' : String(item.image || item.previewImage || record(item.customOption).previewImage || '');
    const source = /^(https?:\/\/|data:|blob:|\/)/.test(image) || image.includes('@') || image.includes('base64') ? image : bundledThumbnail(image, item);
    return <ThumbnailImage key={source} source={source} item={item} />;
}
function ThumbnailImage({ source, item }: { source: string; item: LibraryItem }) {
    const [failed, setFailed] = useState(false), { url, error } = useAssetUrl(source);
    const Icon = isLibraryCombination(item) ? LayoutGrid : resolveComponentIcon(item).icon;
    return url && !failed ? <img className="screen-library-thumbnail" src={url} alt={item.title} loading="lazy" decoding="async" onError={() => setFailed(true)} /> : error || failed ? <span role="img" aria-label={item.title + '预览不可用'} title={error || '预览图加载失败'}><Icon size={22} /></span> : <Icon size={22} />;
}
