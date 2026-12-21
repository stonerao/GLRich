import Color from 'color';

export const pagePalette = ['#6ae5bb', '#69e3de', '#5ac5ee', '#5ac4ee', '#4498ec', '#3c7ddf'];

export function extensionPalette(value: string): { standard: string[]; transparent: string[]; error: string } {
    try {
        const color = Color(value);
        // 原工具逐步转成字符串再解析，保留中间取整才能得到相同色号。
        const dark = Array.from({ length: 27 }, (_, index) => color.darken((index + 1) * .035).toString());
        const standard = [
            ...Array.from({ length: 9 }, (_, index) => Color(color.lighten((index + 1) / 100).toString()).hex()),
            ...dark.slice(0, 18).map(value => Color(value).hex())
        ];
        const transparent = dark.map((value, index) => Color(Color(value).fade((index + 1) / 100).toString()).hexa());
        return { standard, transparent, error: '' };
    } catch { return { standard: [], transparent: [], error: '当前颜色无法生成扩展色，请选择有效的纯色或渐变色标。' }; }
}
