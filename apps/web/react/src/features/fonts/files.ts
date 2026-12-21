export const fontAccept = '.ttf,.otf,.woff,.woff2';
export function fontFileError(file: File) {
    if (!['ttf', 'otf', 'woff', 'woff2'].includes(file.name.split('.').pop()?.toLowerCase() || ''))
        return '支持 TTF、OTF、WOFF、WOFF2 字体';
    return file.size > 5 * 1024 * 1024 ? '字体文件不能超过 5 MB' : '';
}
export const fontCategories = [
    { value: 'all', label: '全部分类' },
    { value: 'serif', label: '衬线字体' },
    { value: 'sans-serif', label: '无衬线字体' },
    { value: 'monospace', label: '等宽字体' },
    { value: 'cursive', label: '手写字体' },
    { value: 'fantasy', label: '装饰字体' },
    { value: 'CUSTOM', label: '上传字体' }
];
