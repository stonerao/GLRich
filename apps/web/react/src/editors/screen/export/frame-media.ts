type FrameMedia = HTMLCanvasElement | HTMLVideoElement;

const visible = (element: HTMLElement, view: Window) => {
    const style = view.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
};

export function inspectFrameMedia(root: HTMLElement, view: Window): FrameMedia[] {
    if ([...root.querySelectorAll<HTMLElement>('iframe')].some(element => visible(element, view))) throw Error('嵌入网页包含嵌套网页，请在原网页中导出');
    const media = [...root.querySelectorAll<FrameMedia>('canvas,video')].filter(element => !element.closest('[data-html2canvas-ignore]') && !element.parentElement?.closest('canvas,video'));
    for (const element of media) {
        if (element.tagName !== 'CANVAS' || !visible(element, view)) continue;
        const canvas = element as HTMLCanvasElement;
        if (!canvas.width || !canvas.height) throw Error('嵌入网页画布尚未准备好，请稍后重试');
        const probe = root.ownerDocument.createElement('canvas'); probe.width = 8; probe.height = 8;
        const context = probe.getContext('2d');
        if (!context) throw Error('浏览器无法读取嵌入网页画布');
        try { context.drawImage(canvas, 0, 0, 8, 8); }
        catch { throw Error('嵌入网页画布无法读取，请检查跨域资源'); }
        let pixels: Uint8ClampedArray;
        try { pixels = context.getImageData(0, 0, 8, 8).data; }
        catch { throw Error('嵌入网页画布无法读取，请检查跨域资源'); }
        if (!pixels.some((value, index) => index % 4 === 3 && value > 0)) {
            const blank = root.ownerDocument.createElement('canvas'); blank.width = canvas.width; blank.height = canvas.height;
            let empty: boolean;
            try { empty = canvas.toDataURL('image/png') === blank.toDataURL('image/png'); }
            catch { throw Error('嵌入网页画布无法读取，请检查跨域资源'); }
            if (empty) throw Error('嵌入网页画布为空或无法确认当前帧，请在原网页中导出');
        }
        // 可见像素证明画布已有上下文，检查类型不会为未初始化的画布创建上下文。
        if (!canvas.getContext('2d')) {
            const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
            if (!gl) throw Error('嵌入网页画布类型暂不支持导出');
            if (!gl.getContextAttributes()?.preserveDrawingBuffer) throw Error('嵌入网页 WebGL 画布无法可靠读取，请在原网页中导出');
        }
    }
    return media;
}

function contentSize(style: CSSStyleDeclaration, axis: 'width' | 'height') {
    const horizontal = axis === 'width', size = parseFloat(style[axis]), sides = horizontal ? ['Left', 'Right'] : ['Top', 'Bottom'];
    const adjustment = style.boxSizing === 'border-box' ? sides.reduce((sum, side) => sum + (parseFloat(style.getPropertyValue('padding-' + side.toLowerCase())) || 0) + (parseFloat(style.getPropertyValue('border-' + side.toLowerCase() + '-width')) || 0), 0) : 0;
    return Math.max(0, size - adjustment);
}

function objectOffset(value: string, space: number) {
    if (value === 'left' || value === 'top') return 0;
    if (value === 'center') return space / 2;
    if (value === 'right' || value === 'bottom') return space;
    if (/^-?\d+(?:\.\d+)?%$/.test(value)) return space * parseFloat(value) / 100;
    if (/^-?\d+(?:\.\d+)?px$/.test(value)) return parseFloat(value);
    throw Error('嵌入网页视频定位方式暂不支持导出');
}

export function restoreFrameVideos(media: FrameMedia[], root: HTMLElement, view: Window) {
    const canvases = [...root.querySelectorAll('canvas')];
    if (canvases.length !== media.length) throw Error('嵌入网页媒体在导出期间发生变化，请重试');
    media.forEach((element, index) => {
        if (element.tagName !== 'VIDEO') return;
        const video = element as HTMLVideoElement, canvas = canvases[index], style = view.getComputedStyle(video);
        for (const property of style) canvas.style.setProperty(property, style.getPropertyValue(property), style.getPropertyPriority(property));
        canvas.className = video.className;
        if (!visible(video, view)) return;
        const width = contentSize(style, 'width'), height = contentSize(style, 'height');
        if (!width || !height || !video.videoWidth || !video.videoHeight) throw Error('嵌入网页视频尚未准备好，请稍后重试');
        canvas.width = Math.max(1, Math.ceil(width)); canvas.height = Math.max(1, Math.ceil(height));
        const context = canvas.getContext('2d'); if (!context) throw Error('浏览器无法读取嵌入网页视频');
        const fit = style.objectFit, scale = fit === 'cover' ? Math.max(width / video.videoWidth, height / video.videoHeight) : Math.min(width / video.videoWidth, height / video.videoHeight);
        const factor = fit === 'none' ? 1 : fit === 'scale-down' ? Math.min(1, scale) : scale;
        const drawWidth = fit === 'fill' ? width : video.videoWidth * factor, drawHeight = fit === 'fill' ? height : video.videoHeight * factor;
        const position = style.objectPosition.trim().split(/\s+/), x = fit === 'fill' ? 0 : objectOffset(position[0] || '50%', width - drawWidth), y = fit === 'fill' ? 0 : objectOffset(position[1] || '50%', height - drawHeight);
        try { context.drawImage(video, x, y, drawWidth, drawHeight); context.getImageData(0, 0, 1, 1); }
        catch { throw Error('嵌入网页视频无法读取，请检查跨域资源'); }
    });
}
