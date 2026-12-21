/**
 * 导航动作代码生成器
 */

import type { CodeGeneratorContext, NavigationActionConfig, NavigationParameter } from './types.js';
import { indentLines, escapeQuotes } from './utils.js';
import { ParameterValueCodeGenerator } from '../parameters/generator.js';
import { isRouteParameterName, navigationActionValues } from '../constants/navigation.js';

function buildNavigationOpenLine(mode: string, urlVar: string, baseIndent: string): string {
    const guard = `${baseIndent}if (window.__GLRICH_RUNTIME__?.isActive?.() === false) return\n`;
    switch (mode) {
        case 'newTab':
            return `${guard}${baseIndent}window.open(${urlVar}, '_blank', 'noopener=yes,noreferrer=yes')\n`;
        case 'newWindow':
            return `${guard}${baseIndent}window.open(${urlVar}, '_blank', 'noopener=yes,noreferrer=yes,width=1200,height=800,resizable=yes')\n`;
        case 'parent':
            return `${guard}${baseIndent}window.parent.location.href = ${urlVar}\n`;
        case 'top':
            return `${guard}${baseIndent}window.top.location.href = ${urlVar}\n`;
        default:
            return `${guard}${baseIndent}window.location.href = ${urlVar}\n`;
    }
}

function generateInternalPageJumpCode(
    actionConfig: NavigationActionConfig,
    openMode: string,
    delayMs: number,
    confirmMsg: string,
    context: CodeGeneratorContext
): string {
    const { indent, varSuffix, eventIndex } = context;
    let code = '';
    const pageUid = actionConfig.pageUid || actionConfig.pageId || '';
    const parameters = generateRouteParameters(actionConfig.params, context);

    if (!pageUid) {
        code += `${indent}console.error('[事件${eventIndex + 1}] 未配置跳转页面')\n`;
        return code;
    }

    const safePageUid = escapeQuotes(pageUid);

    code += parameters.code;

    if (confirmMsg) {
        const safeConfirm = escapeQuotes(confirmMsg);
        code += `${indent}const confirm${varSuffix} = window.confirm('${safeConfirm}')\n`;
        code += `${indent}if (!confirm${varSuffix}) return\n`;
    }

    if (delayMs > 0) {
        code += `${indent}await new Promise(resolve => setTimeout(resolve, ${delayMs}))\n`;
    }
    code += `${indent}if (window.__GLRICH_RUNTIME__?.isActive?.() === false) return\n`;

    // 阻止默认行为（防止外部 a 标签或组件默认行为触发刷新）
    code += `${indent}if (typeof mouseEvent !== 'undefined' && mouseEvent && mouseEvent.preventDefault) {\n`;
    code += `${indent}  mouseEvent.preventDefault()\n`;
    code += `${indent}}\n`;

    // 优先尝试 SPA 跳转
    if (openMode === 'self' || openMode === 'current') {
        code += `${indent}if (window.__navigateToPage) {\n`;
        code += `${indent}  await window.__navigateToPage('${safePageUid}', ${parameters.value})\n`;
        code += `${indent}  return\n`;
        code += `${indent}}\n`;
    }

    // 沿当前入口构造地址，保留 React、分享页和独立运行包的路径及查询上下文。
    code += `${indent}const runtimeHref${varSuffix} = window.__GLRICH_RUNTIME__?.pageHref?.('${safePageUid}', ${parameters.value})\n`;
    code += `${indent}const navUrl${varSuffix} = new URL(window.location.href)\n`;
    code += `${indent}if (!runtimeHref${varSuffix}) {\n`;
    code += `${indent}  navUrl${varSuffix}.pathname = navUrl${varSuffix}.pathname.replace(/\\/chart\\/home\\//, '/chart/preview/')\n`;
    code += `${indent}  for (const [key, value] of Object.entries(${parameters.value})) navUrl${varSuffix}.searchParams.set(key, value)\n`;
    code += `${indent}  navUrl${varSuffix}.searchParams.delete('page')\n`;
    code += `${indent}  navUrl${varSuffix}.searchParams.set('pageUid', '${safePageUid}')\n`;
    code += `${indent}}\n`;
    code += buildNavigationOpenLine(openMode, `(runtimeHref${varSuffix} || navUrl${varSuffix}.toString())`, indent);

    return code;
}

export function generateRouteParameters(params: NavigationParameter[] | undefined, context: CodeGeneratorContext) {
    const { indent, varSuffix, eventVarName = 'mouseEvent', storeVarName = 'chartEditStore' } = context;
    const entries = (params || []).filter(param => typeof param.key === 'string' && isRouteParameterName(param.key.trim()));
    if (!entries.length) return { code: '', value: '{}' };
    const accumulator = `routeParams${varSuffix}`;
    let code = `${indent}const ${accumulator} = new URLSearchParams()\n`;
    entries.forEach((param, index) => {
        const sourceType = param.sourceType || 'static';
        const key = JSON.stringify(param.key.trim());
        if (sourceType === 'static') {
            if (param.value === null) return;
            code += `${indent}${accumulator}.set(${key}, ${JSON.stringify(String(param.value ?? ''))})\n`;
            return;
        }
        if (sourceType !== 'event' && sourceType !== 'component' && sourceType !== 'pageParam' && sourceType !== 'variable' && sourceType !== 'expression') return;
        const suffix = `${varSuffix}_route${index}`;
        const variable = `routeValue${suffix}`;
        code += ParameterValueCodeGenerator.generateValueAccessCode(
            { sourceType, sourceValue: param.sourceValue || (sourceType === 'event' ? 'value' : '') },
            { varName: variable, indent, eventVarName, storeVarName, indexSuffix: suffix }
        );
        code += `${indent}if (${variable} != null) ${accumulator}.set(${key}, String(${variable}))\n`;
    });
    return { code, value: `Object.fromEntries(${accumulator})` };
}

function generateDynamicUrlCode(
    urlSourceType: 'event' | 'component' | 'pageParam' | 'variable' | 'expression' | 'static',
    urlSourceValue: string,
    indent: string,
    varSuffix: string,
    eventVarName: string = 'mouseEvent'
): string {
    let code = '';
    const urlVar = `dynamicUrl${varSuffix}`;

    if (urlSourceType === 'event') {
        code += `${indent}let ${urlVar} = null\n`;
        code += `${indent}try {\n`;
        code += `${indent}  ${urlVar} = ${eventVarName}?.${urlSourceValue}\n`;
        code += `${indent}} catch(e) {\n`;
        code += `${indent}  console.warn('[导航] 无法获取事件参数:', '${urlSourceValue}', e)\n`;
        code += `${indent}}\n`;
    } else if (urlSourceType === 'component') {
        const parts = urlSourceValue.split(':');
        if (parts.length >= 2) {
            const componentId = parts[0];
            const propertyPath = parts.slice(1).join(':');
            const sourceCompVar = `sourceComp${varSuffix}`;

            code += `${indent}let ${urlVar} = null\n`;
            code += `${indent}try {\n`;
            code += `${indent}  const ${sourceCompVar}Found = chartEditStore.findComponentById('${componentId}')\n`;
            code += `${indent}  const ${sourceCompVar} = ${sourceCompVar}Found?.component\n`;
            code += `${indent}  if (${sourceCompVar}) {\n`;
            code += `${indent}    ${urlVar} = ${sourceCompVar}?.${propertyPath}\n`;
            code += `${indent}  }\n`;
            code += `${indent}} catch(e) {\n`;
            code += `${indent}  console.warn('[导航] 无法获取组件属性:', '${urlSourceValue}', e)\n`;
            code += `${indent}}\n`;
        } else {
            code += `${indent}let ${urlVar} = null\n`;
            code += `${indent}console.warn('[导航] 组件属性路径格式错误:', '${urlSourceValue}')\n`;
        }
    } else if (urlSourceType === 'pageParam') {
        code += `${indent}let ${urlVar} = null\n`;
        code += `${indent}try {\n`;
        code += `${indent}  const urlParams${varSuffix} = new URLSearchParams(window.location.search)\n`;
        code += `${indent}  ${urlVar} = urlParams${varSuffix}.get('${urlSourceValue}')\n`;
        code += `${indent}  if (${urlVar} === null) {\n`;
        code += `${indent}    const pageParams${varSuffix} = chartEditStore?.getEditCanvasConfig?.pageParams || []\n`;
        code += `${indent}    const paramDef${varSuffix} = pageParams${varSuffix}.find(p => p.key === '${urlSourceValue}')\n`;
        code += `${indent}    if (paramDef${varSuffix}?.defaultValue !== undefined) {\n`;
        code += `${indent}      ${urlVar} = paramDef${varSuffix}.defaultValue\n`;
        code += `${indent}    }\n`;
        code += `${indent}  }\n`;
        code += `${indent}} catch(e) {\n`;
        code += `${indent}  console.warn('[导航] 无法获取页面参数:', '${urlSourceValue}', e)\n`;
        code += `${indent}}\n`;
    } else if (urlSourceType === 'variable' || urlSourceType === 'expression') {
        code += ParameterValueCodeGenerator.generateValueAccessCode(
            {
                sourceType: urlSourceType,
                sourceValue: urlSourceValue
            },
            {
                varName: urlVar,
                indent,
                eventVarName,
                storeVarName: 'chartEditStore',
                indexSuffix: varSuffix
            }
        );
    }

    return code;
}

function generateUrlParamsCode(
    params: NavigationParameter[] | undefined,
    indent: string,
    varSuffix: string
): string {
    if (!params || params.length === 0) return '';

    let code = `${indent}const urlParams${varSuffix} = new URLSearchParams()\n`;

    params.forEach((param, idx) => {
        if (!param.key) return;
        const paramVarSuffix = `${varSuffix}_p${idx}`;
        const sourceType = param.sourceType || 'static';

        if (sourceType === 'static') {
            const safeValue = escapeQuotes(String(param.value ?? ''));
            code += `${indent}urlParams${varSuffix}.set('${escapeQuotes(param.key)}', '${safeValue}')\n`;
        } else if (sourceType === 'event') {
            code += `${indent}try {\n`;
            code += `${indent}  const paramVal${paramVarSuffix} = mouseEvent?.${param.sourceValue || 'value'}\n`;
            code += `${indent}  if (paramVal${paramVarSuffix} !== undefined && paramVal${paramVarSuffix} !== null) {\n`;
            code += `${indent}    urlParams${varSuffix}.set('${escapeQuotes(param.key)}', String(paramVal${paramVarSuffix}))\n`;
            code += `${indent}  }\n`;
            code += `${indent}} catch(e) {}\n`;
        } else if (sourceType === 'component') {
            const parts = (param.sourceValue || '').split(':');
            if (parts.length >= 2) {
                const componentId = parts[0];
                const propertyPath = parts.slice(1).join(':');
                code += `${indent}try {\n`;
                code += `${indent}  const compFound${paramVarSuffix} = chartEditStore.findComponentById('${componentId}')\n`;
                code += `${indent}  const paramVal${paramVarSuffix} = compFound${paramVarSuffix}?.component?.${propertyPath}\n`;
                code += `${indent}  if (paramVal${paramVarSuffix} !== undefined && paramVal${paramVarSuffix} !== null) {\n`;
                code += `${indent}    urlParams${varSuffix}.set('${escapeQuotes(param.key)}', String(paramVal${paramVarSuffix}))\n`;
                code += `${indent}  }\n`;
                code += `${indent}} catch(e) {}\n`;
            }
        } else if (sourceType === 'pageParam') {
            code += `${indent}try {\n`;
            code += `${indent}  const currentUrlParams${paramVarSuffix} = new URLSearchParams(window.location.search)\n`;
            code += `${indent}  let paramVal${paramVarSuffix} = currentUrlParams${paramVarSuffix}.get('${param.sourceValue || ''}')\n`;
            code += `${indent}  if (paramVal${paramVarSuffix} === null) {\n`;
            code += `${indent}    const pageParams${paramVarSuffix} = chartEditStore?.getEditCanvasConfig?.pageParams || []\n`;
            code += `${indent}    const paramDef${paramVarSuffix} = pageParams${paramVarSuffix}.find(p => p.key === '${param.sourceValue || ''}')\n`;
            code += `${indent}    if (paramDef${paramVarSuffix}?.defaultValue !== undefined) {\n`;
            code += `${indent}      paramVal${paramVarSuffix} = paramDef${paramVarSuffix}.defaultValue\n`;
            code += `${indent}    }\n`;
            code += `${indent}  }\n`;
            code += `${indent}  if (paramVal${paramVarSuffix} !== null) {\n`;
            code += `${indent}    urlParams${varSuffix}.set('${escapeQuotes(param.key)}', paramVal${paramVarSuffix})\n`;
            code += `${indent}  }\n`;
            code += `${indent}} catch(e) {}\n`;
        } else if (sourceType === 'variable' || sourceType === 'expression') {
            code += ParameterValueCodeGenerator.generateValueAccessCode(
                {
                    sourceType,
                    sourceValue: param.sourceValue || ''
                },
                {
                    varName: `paramVal${paramVarSuffix}`,
                    indent,
                    eventVarName: 'mouseEvent',
                    storeVarName: 'chartEditStore',
                    indexSuffix: paramVarSuffix
                }
            );
            code += `${indent}if (paramVal${paramVarSuffix} !== undefined && paramVal${paramVarSuffix} !== null) {\n`;
            code += `${indent}  urlParams${varSuffix}.set('${escapeQuotes(param.key)}', String(paramVal${paramVarSuffix}))\n`;
            code += `${indent}}\n`;
        }
    });

    return code;
}

function generateUrlWithParamsCode(
    baseUrlVar: string,
    hasParams: boolean,
    indent: string,
    varSuffix: string,
    resultUrlVar: string
): string {
    if (!hasParams) return `${indent}const ${resultUrlVar} = ${baseUrlVar}\n`;

    let code = '';
    code += `${indent}const paramsStr${varSuffix} = urlParams${varSuffix}.toString()\n`;
    code += `${indent}const parsedUrl${varSuffix} = new URL(${baseUrlVar}, window.location.href)\n`;
    code += `${indent}urlParams${varSuffix}.forEach((value, key) => parsedUrl${varSuffix}.searchParams.append(key, value))\n`;
    code += `${indent}const ${resultUrlVar} = paramsStr${varSuffix} ? parsedUrl${varSuffix}.toString() : ${baseUrlVar}\n`;
    return code;
}

function generateExternalUrlJumpCode(
    actionConfig: NavigationActionConfig,
    openMode: string,
    delayMs: number,
    confirmMsg: string,
    indent: string,
    varSuffix: string,
    eventIndex: number
): string {
    let code = '';

    const urlSourceType = actionConfig.urlSourceType || 'static';
    const urlSourceValue = actionConfig.urlSourceValue || '';
    const externalUrl = actionConfig.externalUrl || '';
    const params = actionConfig.params || [];
    const hasParams = params.length > 0 && params.some((p) => p.key);
    const urlVar = `navUrl${varSuffix}`;
    const baseUrlVar = `baseUrl${varSuffix}`;

    const buildNavBody = (urlVarName: string, innerIndent: string) => {
        return buildNavigationOpenLine(openMode, urlVarName, innerIndent);
    };

    const emitNavigation = (urlVarName: string) => {
        let navBlock = buildNavBody(urlVarName, confirmMsg ? `${indent}  ` : indent);

        if (confirmMsg) {
            const safeConfirm = escapeQuotes(confirmMsg);
            navBlock =
                `${indent}const confirm${varSuffix} = window.confirm('${safeConfirm}')\n` +
                `${indent}if (confirm${varSuffix}) {\n` +
                navBlock +
                `${indent}}\n`;
        }

        if (delayMs > 0) {
            navBlock =
                `${indent}setTimeout(() => {\n` +
                `${indentLines(navBlock.trimEnd(), `${indent}  `)}\n` +
                `${indent}}, ${delayMs})\n`;
        }

        return navBlock;
    };

    if (hasParams) {
        code += generateUrlParamsCode(params, indent, varSuffix);
    }

    if (urlSourceType === 'static') {
        const url = externalUrl || '';
        if (!url) {
            code += `${indent}console.error('[事件${eventIndex + 1}] 未配置外部URL')\n`;
            return code;
        }
        code += `${indent}const ${baseUrlVar} = ${JSON.stringify(url)}\n`;
        code += generateUrlWithParamsCode(baseUrlVar, hasParams, indent, varSuffix, urlVar);
        code += emitNavigation(urlVar);
    } else {
        code += generateDynamicUrlCode(urlSourceType, urlSourceValue, indent, varSuffix);
        const dynamicUrlVar = `dynamicUrl${varSuffix}`;

        code += `${indent}if (${dynamicUrlVar}) {\n`;
        code += `${indent}  const ${baseUrlVar} = String(${dynamicUrlVar})\n`;
        code +=
            indentLines(
                generateUrlWithParamsCode(baseUrlVar, hasParams, `${indent}  `, varSuffix, urlVar).trimEnd(),
                ''
            ) + '\n';
        code += indentLines(emitNavigation(urlVar).trimEnd(), `${indent}  `) + '\n';
        code += `${indent}} else {\n`;
        code += `${indent}  console.error('[事件${eventIndex + 1}] 无法获取动态URL值')\n`;
        code += `${indent}}\n`;
    }

    return code;
}

export function generateNavigationActionCode(
    actionId: 'jumpToInternalPage' | 'jumpToExternalUrl',
    actionConfig: NavigationActionConfig,
    context: CodeGeneratorContext
): string {
    const { indent, varSuffix, eventIndex } = context;

    const values = navigationActionValues(actionConfig), { openMode } = values;
    const delayMs = values.delayMs;
    const normalized = { ...actionConfig, externalUrl: values.externalUrl };
    const confirmMsg = actionConfig.showConfirm ? actionConfig.confirmMessage || '确认跳转？' : '';
    const guard = `${indent}if (window.__GLRICH_RUNTIME__?.isActive?.() === false) return\n`;

    if (actionId === 'jumpToInternalPage') {
        return guard + generateInternalPageJumpCode(normalized, openMode, delayMs, confirmMsg, context);
    } else if (actionId === 'jumpToExternalUrl') {
        return guard + generateExternalUrlJumpCode(normalized, openMode, delayMs, confirmMsg, indent, varSuffix, eventIndex);
    } else {
        return `${indent}console.warn('[事件${eventIndex + 1}] 未识别的导航动作')\n`;
    }
}
