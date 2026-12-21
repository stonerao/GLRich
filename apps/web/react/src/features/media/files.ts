import type { MediaType } from '../../api/media';

export const mediaFileTypes = {
    IMAGE: {
        accept: 'image/jpeg,image/png,image/gif,image/webp,image/svg+xml',
        extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'],
        maxSize: 10 * 1024 * 1024,
        hint: 'JPG、PNG、GIF、WebP、SVG，最大 10 MB'
    },
    VIDEO: {
        accept: 'video/mp4,video/webm,video/quicktime',
        extensions: ['mp4', 'webm', 'mov'],
        maxSize: 100 * 1024 * 1024,
        hint: 'MP4、WebM、MOV，最大 100 MB'
    }
};
export function mediaFileError(file: File, type: MediaType) {
    const configuration = mediaFileTypes[type];
    if (!configuration.extensions.includes(file.name.split('.').pop()?.toLowerCase() || ''))
        return '文件格式不匹配：' + configuration.hint;
    return file.size > configuration.maxSize
        ? '文件大小不能超过 ' + configuration.maxSize / 1024 / 1024 + ' MB'
        : '';
}
export function quotaBytes(bytes: number) {
    const index = bytes < 1000 ? 0 : Math.min(3, Math.floor(Math.log10(bytes) / 3));
    return Number((bytes / 1000 ** index).toFixed(2)) + ' ' + ['B', 'KB', 'MB', 'GB'][index];
}
export function mediaFileSize(bytes: number) {
    if (bytes === 0) return '0 B';
    const index = Math.min(3, Math.max(0, Math.floor(Math.log(bytes) / Math.log(1024))));
    return Number((bytes / 1024 ** index).toFixed(2)) + ' ' + ['B', 'KB', 'MB', 'GB'][index];
}
