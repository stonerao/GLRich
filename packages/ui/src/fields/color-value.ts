export interface PickerColor { hex: string; alpha: number }

export function readPickerColor(element: HTMLElement, value: string): PickerColor | null {
    element.style.backgroundColor = '';
    element.style.backgroundColor = value;
    if (!element.style.backgroundColor) return null;
    const css = element.ownerDocument.defaultView!.getComputedStyle(element).backgroundColor;
    const rgb = css.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
    // 直接读取计算后的RGB，透明度为0时也保留原RGB，避免像素预乘丢失颜色。
    if (rgb) return { hex: '#' + rgb.slice(1, 4).map(channel => Math.round(Number(channel)).toString(16).padStart(2, '0')).join(''), alpha: rgb[4] === undefined ? 1 : Number(rgb[4]) };
    const canvas = element.ownerDocument.createElement('canvas'); canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = css; context.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
    return { hex: '#' + [red, green, blue].map(channel => channel.toString(16).padStart(2, '0')).join(''), alpha: alpha / 255 };
}

export function colorWithAlpha(hex: string, alpha: number): string {
    return alpha === 1 ? hex : hex + Math.round(alpha * 255).toString(16).padStart(2, '0');
}
