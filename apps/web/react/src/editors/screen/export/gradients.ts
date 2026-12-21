import { copyBoxGeometry, nativeCssImage, requireNativeCssImageSupport, splitCssList } from './nativeCssImage';

const properties = ['background-size', 'background-position', 'background-origin', 'background-clip', 'background-repeat', 'background-attachment'] as const;
const gradient = /^(?:-(?:webkit|moz|ms|o)-)?(?:repeating-)?(?:linear|radial|conic)-gradient\(/i;
type BackgroundProperty = typeof properties[number];
type BackgroundLayers = Record<BackgroundProperty, string[]>;

export async function normalizeExportGradients(document: Document, root: HTMLElement) {
    const view = document.defaultView;
    if (!view) throw Error('浏览器无法处理画布渐变');
    const pending: { element: HTMLElement; style: CSSStyleDeclaration; images: string[]; layers: BackgroundLayers; eligible: boolean[] }[] = [];
    for (const element of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
        if (!element.offsetWidth || !element.offsetHeight) continue;
        const style = view.getComputedStyle(element), images = splitCssList(style.backgroundImage);
        if (!images.some(image => gradient.test(image)) || splitCssList(style.backgroundBlendMode).some(mode => mode && mode !== 'normal')) continue;
        const layers = Object.fromEntries(properties.map(property => [property, splitCssList(style.getPropertyValue(property))])) as BackgroundLayers;
        const value = (property: BackgroundProperty, index: number) => layers[property][index % layers[property].length];
        if (images.some((_, index) => value('background-attachment', index) !== 'scroll' || value('background-clip', index) === 'text')) continue;
        const eligible = images.map(image => gradient.test(image));
        if (eligible.some(Boolean)) pending.push({ element, style, images, layers, eligible });
    }
    if (!pending.length) return;
    await requireNativeCssImageSupport(document, 'gradient');
    const cache = new Map<string, string>(), empty = nativeCssImage(document, 1, 1, () => undefined);
    for (const { element, style, images, layers, eligible } of pending) {
        const width = element.offsetWidth, height = element.offsetHeight, output: string[] = [];
        const outputLayers = Object.fromEntries(properties.map(property => [property, []])) as unknown as BackgroundLayers;
        const value = (property: BackgroundProperty, index: number) => layers[property][index % layers[property].length];
        for (let index = 0; index < images.length;) {
            if (!eligible[index]) {
                output.push(images[index] === 'none' ? `url("${empty}")` : images[index]);
                for (const property of properties) outputLayers[property].push(value(property, index));
                index++; continue;
            }
            const indices = [index];
            while (++index < images.length && eligible[index]) indices.push(index);
            const background = Object.fromEntries(properties.map(property => [property, indices.map(item => value(property, item)).join(', ')])) as Record<BackgroundProperty, string>;
            const key = JSON.stringify([width, height, indices.map(item => images[item]), background, style.color, style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth, style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius, style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]);
            let image = cache.get(key);
            if (!image) {
                image = nativeCssImage(document, width, height, box => {
                    copyBoxGeometry(box, style); box.style.backgroundImage = indices.map(item => images[item]).join(', ');
                    for (const property of properties) box.style.setProperty(property, background[property]);
                });
                cache.set(key, image);
            }
            output.push(`url("${image}")`);
            outputLayers['background-size'].push('100% 100%'); outputLayers['background-position'].push('0px 0px');
            outputLayers['background-origin'].push('border-box'); outputLayers['background-clip'].push('border-box');
            outputLayers['background-repeat'].push('no-repeat'); outputLayers['background-attachment'].push('scroll');
        }
        const colorClip = value('background-clip', images.length - 1);
        if (outputLayers['background-clip'].at(-1) !== colorClip) {
            output.push(`url("${empty}")`);
            outputLayers['background-size'].push('100% 100%'); outputLayers['background-position'].push('0px 0px');
            outputLayers['background-origin'].push('border-box'); outputLayers['background-clip'].push(colorClip);
            outputLayers['background-repeat'].push('no-repeat'); outputLayers['background-attachment'].push('scroll');
        }
        // 浏览器按原样绘制渐变，图片层仍保持原来的顺序与裁剪。
        element.style.setProperty('background-image', output.join(', '), 'important');
        for (const property of properties) element.style.setProperty(property, outputLayers[property].join(', '), 'important');
    }
}
