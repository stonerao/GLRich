export function shareDateInput(value?: string | null) {
    if (!value) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export const shareDate = (value?: string | null) => (value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '不限');
export const shareIsExpired = (share: { expireTime?: string | null }) => Boolean(share.expireTime && new Date(share.expireTime).getTime() <= Date.now());
export function shareDisplayState(share: { status: number; expireTime?: string | null }) {
    if (share.status !== 1) return { label: '停用', tone: 'neutral' } as const;
    if (shareIsExpired(share)) return { label: '已过期', tone: 'warning' } as const;
    return { label: '启用', tone: 'success' } as const;
}

const shareAccessMessages: Readonly<Record<string, string>> = {
    'Invalid password': '访问密码不正确。',
    'Share disabled': '此分享已停用。',
    'Share expired': '此分享已过期。',
    'Share visit limit reached': '此分享已达到访问上限。',
    'Share not found': '找不到此分享。'
};
export const shareAccessMessage = (message?: string) => message && (shareAccessMessages[message] ?? message);
export const projectShareUrl = (code: string) =>
    new URL(import.meta.env.BASE_URL + 'glrich/share/' + encodeURIComponent(code), window.location.origin).href;
export const shortShareUrl = (code: string) =>
    new URL(import.meta.env.BASE_URL + 's/' + encodeURIComponent(code), window.location.origin).href;
