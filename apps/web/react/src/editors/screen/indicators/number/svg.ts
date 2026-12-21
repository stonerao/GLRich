const namespace = 'http://www.w3.org/2000/svg';
export function numberSvgImage(source: string, color: string, size: number, playing: boolean) {
    const document = new DOMParser().parseFromString(source, 'image/svg+xml'),
        svg = document.documentElement;
    if (
        document.querySelector('parsererror') ||
        svg.localName !== 'svg' ||
        svg.namespaceURI !== namespace
    )
        throw Error('SVG 文件格式无效');
    svg.setAttribute('class', (svg.getAttribute('class') || '') + ' screen-number-svg-source');
    const wrapper = document.createElementNS(namespace, 'svg');
    wrapper.setAttribute('width', String(size));
    wrapper.setAttribute('height', String(size));
    wrapper.setAttribute('viewBox', `0 0 ${size} ${size}`);
    wrapper.style.color = color;
    const style = document.createElementNS(namespace, 'style');
    style.textContent =
        '.screen-number-svg-source{width:100%;height:100%;fill:currentColor}.screen-number-svg-source path,.screen-number-svg-source circle,.screen-number-svg-source rect,.screen-number-svg-source polygon,.screen-number-svg-source line,.screen-number-svg-source polyline{fill:currentColor}' +
        (playing ? '' : '*{animation-play-state:paused!important}');
    if (!playing)
        for (const animation of svg.querySelectorAll(
            'animate,animateTransform,animateMotion,set,discard'
        ))
            animation.setAttribute('begin', 'indefinite');
    wrapper.append(svg, style);
    return new XMLSerializer().serializeToString(wrapper);
}
