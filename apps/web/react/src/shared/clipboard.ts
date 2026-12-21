export async function copyText(value: string) {
    if (navigator.clipboard && window.isSecureContext) {
        try { await navigator.clipboard.writeText(value); return; } catch { /* 继续尝试页面内复制。 */ }
    }
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const input = document.createElement('textarea');
    input.value = value;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    (previous?.closest('[role="dialog"]') || document.body).appendChild(input);
    try {
        input.focus();
        input.select();
        if (!document.execCommand('copy')) throw Error('复制链接失败');
    } finally {
        input.remove();
        previous?.focus();
    }
}
