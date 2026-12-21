/**
 * 显示/隐藏动作代码生成器
 * 使用动画模板系统简化代码生成
 */

import type { CodeGeneratorContext, DisplayActionConfig } from './types.js';
import {
    getAnimationDuration,
    ANIMATION_TEMPLATES,
    generateSetStylesCode,
    getAnimationProperties,
    needsDynamicWidth,
    getAnimationDirection,
    type AnimationType
} from './utils.js';

/** 动画配置参数 */
interface AnimationParams {
    isEnabled: boolean;
    type: AnimationType;
    duration: number;
    delay: number;
    opacity: number;
    opacitySet: boolean;
}

/**
 * 解析动画配置
 */
function parseAnimationConfig(actionConfig: DisplayActionConfig): AnimationParams {
    const animationConfig = actionConfig.animation || ({} as any);
    const animationSpeed = animationConfig.speed || 'normal';
    const animationDuration = animationConfig.duration ?? 0.5;

    return {
        isEnabled: animationConfig.enabled === true,
        type: (animationConfig.type || 'fadeIn') as AnimationType,
        duration: getAnimationDuration(animationSpeed, animationDuration),
        delay: animationConfig.delay || 0,
        opacity: actionConfig.opacity !== undefined ? actionConfig.opacity : 1,
        opacitySet: actionConfig.opacity !== undefined
    };
}

/**
 * 生成动画初始化代码（公共部分）
 */
function generateAnimationSetup(compId: string, indent: string, varSuffix: string, params: AnimationParams, restoreOpacity: boolean | string = params.opacitySet): string {
    let code = `${indent}const elem${varSuffix} = document.getElementById(${JSON.stringify(compId)}) || document.querySelector('[data-id="' + CSS.escape(${JSON.stringify(compId)}) + '"]')
${indent}const animDuration${varSuffix} = ${params.duration}
${indent}const animDelay${varSuffix} = ${params.delay}
${indent}const originalStyles${varSuffix} = Object.fromEntries(${JSON.stringify(getAnimationProperties(params.type))}.map(property => [property, { value: elem${varSuffix}?.style.getPropertyValue(property) || '', priority: elem${varSuffix}?.style.getPropertyPriority(property) || '' }]))
${indent}const targetOpacity${varSuffix} = ${params.opacitySet ? params.opacity : `elem${varSuffix} ? Number(window.getComputedStyle(elem${varSuffix}).opacity) : 1`}
${indent}if (elem${varSuffix}) displayRun${varSuffix}.cleanup = () => {
${restoreStyles(varSuffix, indent + '  ', restoreOpacity)}${indent}  delete window.__GLRICH_HIDE_ANIM_TIMERS?.[${JSON.stringify(compId)}]
${indent}}
`;
    // 如果是左右移动动画，添加动态宽度获取
    if (needsDynamicWidth(params.type)) {
        const direction = getAnimationDirection(params.type);
        code += `${indent}const elemWidth${varSuffix} = elem${varSuffix} ? elem${varSuffix}.offsetWidth : 100
${indent}const slideOffset${varSuffix} = ${direction} * elemWidth${varSuffix}
`;
    }
    return code;
}

function restoreStyles(varSuffix: string, indent: string, opacity: boolean | string): string {
    return `${indent}for (const [property, original] of Object.entries(originalStyles${varSuffix})) {
${indent}  if (${opacity} && property === 'opacity') elem${varSuffix}.style.setProperty(property, String(targetOpacity${varSuffix}), original.priority)
${indent}  else if (original.value) elem${varSuffix}.style.setProperty(property, original.value, original.priority)
${indent}  else elem${varSuffix}.style.removeProperty(property)
${indent}}
`;
}

/**
 * 生成显示动画代码
 */
function generateShowAnimationCode(_compId: string, indent: string, varSuffix: string, params: AnimationParams): string {
    const template = ANIMATION_TEMPLATES[params.type];
    const elemVar = `elem${varSuffix}`;
    const usesDynamicWidth = needsDynamicWidth(params.type);

    // 生成初始样式设置
    let initialStylesCode = '';
    if (usesDynamicWidth) {
        // 动态宽度：使用 slideOffset 变量
        initialStylesCode = `${indent}      ${elemVar}.style.setProperty('opacity', '0', 'important')
${indent}      ${elemVar}.style.setProperty('transform', 'translateX(' + slideOffset${varSuffix} + 'px)', 'important')
`;
    } else {
        const initialStyles = { ...template.initial };
        initialStylesCode = generateSetStylesCode(elemVar, initialStyles, `${indent}      `);
    }

    // 生成最终样式设置（替换 opacity 为目标值）
    const finalStyles = { ...template.final };
    if ('opacity' in finalStyles) {
        finalStyles.opacity = `' + targetOpacity${varSuffix} + '`;
    }
    const finalStylesCode =
        Object.entries(finalStyles)
            .map(([prop, value]) => {
                if (prop === 'opacity') {
                    return `${indent}          ${elemVar}.style.setProperty('opacity', String(targetOpacity${varSuffix}), 'important')`;
                }
                return `${indent}          ${elemVar}.style.setProperty('${prop}', '${value}', 'important')`;
            })
            .join('\n') + '\n';

    // 生成清除样式代码
    const removeStylesCode = restoreStyles(varSuffix, `${indent}            `, params.opacitySet);

    return `${indent}      ${elemVar}.style.setProperty('display', 'block', 'important')
${initialStylesCode}${indent}      void ${elemVar}.offsetHeight
${indent}      setTimeout(() => {
${indent}        if (!displayCurrent${varSuffix}()) return
${indent}        requestAnimationFrame(() => {
${indent}          if (!displayCurrent${varSuffix}()) return
${indent}          ${elemVar}.style.setProperty('transition', 'all ' + animDuration${varSuffix} + 's ease', 'important')
${finalStylesCode}${indent}          setTimeout(() => {
${indent}            if (!displayCurrent${varSuffix}()) return
${removeStylesCode}${indent}            delete displayRun${varSuffix}.cleanup
${indent}          }, animDuration${varSuffix} * 1000)
${indent}        })
${indent}      }, animDelay${varSuffix} * 1000)
`;
}

function generateMountedShowCode(compId: string, indent: string, varSuffix: string, params: AnimationParams): string {
    return `${indent}__GLRICH_RUNTIME__.setVisibility(${JSON.stringify(compId)}, true)
${indent}requestAnimationFrame(() => {
${indent}  if (!displayCurrent${varSuffix}()) return
${generateAnimationSetup(compId, indent + '  ', varSuffix, params)}${indent}  if (elem${varSuffix}) {
${generateShowAnimationCode(compId, indent + '  ', varSuffix, params)}${indent}  }
${indent}})
`;
}

/**
 * 生成隐藏动画代码
 */
function generateHideAnimationCode(compId: string, indent: string, varSuffix: string, params: AnimationParams): string {
    const template = ANIMATION_TEMPLATES[params.type];
    const elemVar = `elem${varSuffix}`;
    const usesDynamicWidth = needsDynamicWidth(params.type);

    // 隐藏时使用 hideTarget 或 initial 样式
    let hideStylesCode = '';
    if (usesDynamicWidth) {
        // 动态宽度：使用 slideOffset 变量
        hideStylesCode = `${indent}            ${elemVar}.style.setProperty('opacity', '0', 'important')
${indent}            ${elemVar}.style.setProperty('transform', 'translateX(' + slideOffset${varSuffix} + 'px)', 'important')
`;
    } else {
        const hideStyles = template.hideTarget || template.initial;
        hideStylesCode = generateSetStylesCode(elemVar, hideStyles, `${indent}            `);
    }

    // 生成清除样式代码
    const removeStylesCode = restoreStyles(varSuffix, `${indent}              `, false);

    return `${indent}      if (!window.__GLRICH_HIDE_ANIM_TIMERS) window.__GLRICH_HIDE_ANIM_TIMERS = {}
${indent}      if (window.__GLRICH_HIDE_ANIM_TIMERS[${JSON.stringify(compId)}]) return
${indent}      window.__GLRICH_HIDE_ANIM_TIMERS[${JSON.stringify(compId)}] = true
${indent}      requestAnimationFrame(() => {
${indent}        if (!displayCurrent${varSuffix}()) return
${indent}        ${elemVar}.style.setProperty('display', 'block', 'important')
${indent}        ${elemVar}.style.setProperty('transition', 'all ' + animDuration${varSuffix} + 's ease', 'important')
${indent}        setTimeout(() => {
${indent}          if (!displayCurrent${varSuffix}()) return
${indent}          requestAnimationFrame(() => {
${indent}            if (!displayCurrent${varSuffix}()) return
${hideStylesCode}${indent}            setTimeout(() => {
${indent}              if (!displayCurrent${varSuffix}()) return
${indent}              __GLRICH_RUNTIME__.setVisibility(${JSON.stringify(compId)}, false)
${removeStylesCode}${indent}              delete window.__GLRICH_HIDE_ANIM_TIMERS?.[${JSON.stringify(compId)}]
${indent}              delete displayRun${varSuffix}.cleanup
${indent}            }, animDuration${varSuffix} * 1000)
${indent}          })
${indent}        }, animDelay${varSuffix} * 1000)
${indent}      })
`;
}

/**
 * 生成显示组件的代码
 */
function generateShowCode(compId: string, indent: string, varSuffix: string, params: AnimationParams): string {
    let code = `${indent}// 显示组件\n`;
    code += `${indent}const isHidden${varSuffix} = chartEditStore?.findComponentById?.(${JSON.stringify(compId)})?.component?.status?.hide ?? false\n`;
    code += `${indent}if (isHidden${varSuffix}) {\n`;

    if (params.isEnabled) {
        code += generateAnimationSetup(compId, `${indent}  `, varSuffix, params);
        code += `${indent}  if (elem${varSuffix}) {\n`;
        code += `${indent}    __GLRICH_RUNTIME__.setVisibility(${JSON.stringify(compId)}, true)\n`;
        code += generateShowAnimationCode(compId, indent, varSuffix, params);
        code += `${indent}  } else {\n`;
        code += generateMountedShowCode(compId, `${indent}    `, varSuffix, params);
        code += `${indent}  }\n`;
    } else {
        code += `${indent}  __GLRICH_RUNTIME__.setVisibility(${JSON.stringify(compId)}, true)\n`;
    }

    code += `${indent}}\n`;
    return code;
}

/**
 * 生成隐藏组件的代码
 */
function generateHideCode(compId: string, indent: string, varSuffix: string, params: AnimationParams): string {
    let code = `${indent}// 隐藏组件\n`;
    code += `${indent}const isHidden${varSuffix} = chartEditStore?.findComponentById?.(${JSON.stringify(compId)})?.component?.status?.hide ?? false\n`;
    code += `${indent}if (!isHidden${varSuffix}) {\n`;

    if (params.isEnabled) {
        code += generateAnimationSetup(compId, `${indent}  `, varSuffix, params, false);
        code += `${indent}  if (elem${varSuffix}) {\n`;
        code += generateHideAnimationCode(compId, indent, varSuffix, params);
        code += `${indent}  } else {\n`;
        code += `${indent}    __GLRICH_RUNTIME__.setVisibility(${JSON.stringify(compId)}, false)\n`;
        code += `${indent}  }\n`;
    } else {
        code += `${indent}  __GLRICH_RUNTIME__.setVisibility(${JSON.stringify(compId)}, false)\n`;
    }

    code += `${indent}}\n`;
    return code;
}

/**
 * 生成显隐切换组件的代码
 */
function generateToggleCode(compId: string, indent: string, varSuffix: string, params: AnimationParams): string {
    let code = `${indent}// 显隐切换\n`;
    code += `${indent}const isHidden${varSuffix} = chartEditStore?.findComponentById?.(${JSON.stringify(compId)})?.component?.status?.hide ?? false\n`;

    if (params.isEnabled) {
        code += generateAnimationSetup(compId, indent, varSuffix, params, `${params.opacitySet} && isHidden${varSuffix}`);
        code += `${indent}if (elem${varSuffix}) {\n`;
        code += `${indent}  if (isHidden${varSuffix}) {\n`;
        code += `${indent}    __GLRICH_RUNTIME__.setVisibility(${JSON.stringify(compId)}, true)\n`;
        code += generateShowAnimationCode(compId, `${indent}  `, varSuffix, params);
        code += `${indent}  } else {\n`;
        code += generateHideAnimationCode(compId, `${indent}  `, varSuffix, params);
        code += `${indent}  }\n`;
        code += `${indent}} else {\n`;
        code += `${indent}  if (isHidden${varSuffix}) {\n`;
        code += generateMountedShowCode(compId, `${indent}    `, varSuffix, params);
        code += `${indent}  } else __GLRICH_RUNTIME__.setVisibility(${JSON.stringify(compId)}, false)\n`;
        code += `${indent}}\n`;
    } else {
        code += `${indent}__GLRICH_RUNTIME__.setVisibility(${JSON.stringify(compId)})\n`;
    }

    return code;
}

/**
 * 生成显示/隐藏动作代码（主入口）
 */
export function generateDisplayActionCode(
    actionId: 'show' | 'hide' | 'toggle',
    targetComponents: string[],
    actionConfig: DisplayActionConfig,
    context: CodeGeneratorContext
): string {
    const { indent, varSuffix } = context;
    const params = parseAnimationConfig(actionConfig);

    let code = `${indent}// 显示/隐藏组件\n`;

    targetComponents.forEach((compId: string, compIndex: number) => {
        const compVarSuffix = `${varSuffix}_c${compIndex}`;
        code += `${indent}if (!window.__GLRICH_DISPLAY_ACTIONS) window.__GLRICH_DISPLAY_ACTIONS = {}\n`;
        code += `${indent}window.__GLRICH_DISPLAY_ACTIONS[${JSON.stringify(compId)}]?.cleanup?.()\n`;
        code += `${indent}const displayRun${compVarSuffix} = {}\n`;
        code += `${indent}window.__GLRICH_DISPLAY_ACTIONS[${JSON.stringify(compId)}] = displayRun${compVarSuffix}\n`;
        code += `${indent}const displayCurrent${compVarSuffix} = () => window.__GLRICH_DISPLAY_ACTIONS[${JSON.stringify(compId)}] === displayRun${compVarSuffix}\n`;

        switch (actionId) {
            case 'show':
                code += generateShowCode(compId, indent, compVarSuffix, params);
                break;
            case 'hide':
                code += generateHideCode(compId, indent, compVarSuffix, params);
                break;
            case 'toggle':
                code += generateToggleCode(compId, indent, compVarSuffix, params);
                break;
        }
        const effect = JSON.stringify(actionConfig.effect || 'normal'), opacity = actionConfig.opacity === undefined ? 'undefined' : JSON.stringify(actionConfig.opacity);
        const showing = actionId === 'show' ? 'true' : actionId === 'hide' ? 'false' : `isHidden${compVarSuffix}`;
        code += `${indent}__GLRICH_RUNTIME__.setDisplayEffect?.(${JSON.stringify(compId)}, ${showing} ? ${effect} : 'normal', ${showing} ? ${opacity} : undefined)\n`;
    });

    return code;
}
