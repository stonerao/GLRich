import type { CodeGeneratorContext } from './types.js';

interface AnimationActionConfig {
    type?: string;
    duration?: number;
    easing?: string;
    direction?: string;
    iterationCount?: number;
    delay?: number;
    properties?: string[];
}

export function generateAnimationActionCode(targets: string[], config: AnimationActionConfig, context: CodeGeneratorContext): string {
    const { indent, varSuffix } = context;
    const easing = { bounce: 'cubic-bezier(0.34, 1.56, 0.64, 1)', elastic: 'cubic-bezier(0.68, -0.55, 0.265, 1.55)' };
    const options = {
        duration: (config.duration ?? 0.5) * 1000,
        delay: (config.delay ?? 0) * 1000,
        iterations: config.iterationCount ?? 1,
        direction: config.direction ?? 'normal',
        easing: easing[config.easing as keyof typeof easing] ?? config.easing ?? 'ease-in-out',
        fill: 'none'
    };
    // Web Animations 不修改 inline 样式，取消和结束后自动还原作者样式。
    return `${indent}await (async () => {
${indent}  const presets = {
${indent}    fadeIn: [{ opacity: 0 }, { opacity: 1 }],
${indent}    slideIn: [{ transform: 'translateX(-100%)' }, { transform: 'translateX(0)' }],
${indent}    scaleIn: [{ transform: 'scale(0.3)' }, { transform: 'scale(1)' }],
${indent}    rotateIn: [{ opacity: 0, transform: 'rotate(-200deg)' }, { opacity: 1, transform: 'rotate(0deg)' }],
${indent}    bounceIn: [{ opacity: 0, transform: 'scale(0.3)' }, { opacity: 1, transform: 'scale(1.1)' }, { opacity: 1, transform: 'scale(0.9)' }, { opacity: 1, transform: 'scale(1)' }],
${indent}    wobble: [{ transform: 'translateX(0) rotate(0deg)' }, { transform: 'translateX(-15%) rotate(-5deg)' }, { transform: 'translateX(10%) rotate(3deg)' }, { transform: 'translateX(-5%) rotate(-2deg)' }, { transform: 'translateX(0) rotate(0deg)' }],
${indent}    flash: [{ opacity: 1 }, { opacity: 0 }, { opacity: 1 }, { opacity: 0 }, { opacity: 1 }]
${indent}  }
${indent}  const preset = presets[${JSON.stringify(config.type ?? 'fadeIn')}] || presets.fadeIn
${indent}  const properties = ${JSON.stringify(config.properties ?? ['opacity', 'transform'])}
${indent}  const targets = ${JSON.stringify(targets)}
${indent}  const elements = new Map(Array.from(document.querySelectorAll('[data-id]'), element => [element.getAttribute('data-id'), element]))
${indent}  const runs${varSuffix} = targets.map(id => {
${indent}    const element = document.getElementById(id) || elements.get(id)
${indent}    if (!element?.animate) return
${indent}    if (!window.__GLRICH_DISPLAY_ACTIONS) window.__GLRICH_DISPLAY_ACTIONS = {}
${indent}    const actions = window.__GLRICH_DISPLAY_ACTIONS
${indent}    actions[id]?.cleanup?.()
${indent}    const style = window.getComputedStyle(element)
${indent}    const frames = preset.map((frame, index) => {
${indent}      const next = { offset: index / (preset.length - 1) }
${indent}      if (properties.includes('opacity') && frame.opacity !== undefined) next.opacity = Number(style.opacity) * frame.opacity
${indent}      if (properties.includes('transform') && frame.transform !== undefined) next.transform = (style.transform === 'none' ? '' : style.transform + ' ') + frame.transform
${indent}      if (index === 0 || index === preset.length - 1) {
${indent}        if (properties.includes('color')) next.color = index === 0 ? 'transparent' : style.color
${indent}        if (properties.includes('size')) { next.width = index === 0 ? '0px' : style.width; next.height = index === 0 ? '0px' : style.height }
${indent}      }
${indent}      return next
${indent}    })
${indent}    if (!frames.some(frame => Object.keys(frame).length > 1)) return
${indent}    const animation = element.animate(frames, ${JSON.stringify(options)})
${indent}    const run = { cleanup() { animation.cancel(); if (actions[id] === run) delete actions[id] } }
${indent}    actions[id] = run
${indent}    return animation.finished.catch(() => {}).finally(() => { if (actions[id] === run) run.cleanup() })
${indent}  })
${indent}  await Promise.all(runs${varSuffix})
${indent}})()
`;
}
