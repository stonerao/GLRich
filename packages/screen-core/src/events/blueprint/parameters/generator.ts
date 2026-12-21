/**
 * 参数值代码生成器
 * 用于生成从不同来源获取参数值的代码
 */

import type { ParameterValueConfig, CodeGenerationContext, ParameterTransformStep } from './types.js';
import { parseEventParamPath, parseComponentPropertyPath } from './paths.js';

/**
 * 参数值代码生成器
 */
export class ParameterValueCodeGenerator {
    /**
     * 生成获取参数值的代码
     * @param config 参数值配置
     * @param context 代码生成上下文
     * @returns 生成的代码字符串
     */
    static generateValueAccessCode(config: ParameterValueConfig, context: CodeGenerationContext): string {
        const {
            varName,
            indent,
            eventVarName = 'mouseEvent',
            storeVarName = 'chartEditStore',
            indexSuffix = ''
        } = context;

        let code = '';

        switch (config.sourceType) {
            case 'static':
                // 静态值：直接赋值
                code += `${indent}let ${varName} = ${JSON.stringify(config.sourceValue)}\n`;
                break;

            case 'event':
                // 事件参数：从事件对象中获取
                code += this.generateEventParamAccessCode(config.sourceValue, {
                    varName,
                    indent,
                    eventVarName
                });
                break;

            case 'component':
                // 组件属性：从其他组件中获取
                code += this.generateComponentPropertyAccessCode(config.sourceValue, {
                    varName,
                    indent,
                    storeVarName,
                    indexSuffix
                });
                break;

            case 'pageParam':
                // 页面参数：从 URL query 中获取
                code += this.generatePageParamAccessCode(config.sourceValue, {
                    varName,
                    indent,
                    storeVarName,
                    indexSuffix
                });
                break;

            case 'variable':
                // 页面变量：从 GLRICH runtime 或画布变量配置中获取
                code += this.generateVariableAccessCode(config.sourceValue, {
                    varName,
                    indent,
                    storeVarName,
                    indexSuffix
                });
                break;

            case 'expression':
                // 受控表达式：提供 event、components、variables、pageParams 上下文
                code += this.generateExpressionAccessCode(config.sourceValue, {
                    varName,
                    indent,
                    eventVarName,
                    storeVarName,
                    indexSuffix
                });
                break;

            default:
                // 未知类型，生成 null
                code += `${indent}let ${varName} = null\n`;
                code += `${indent}console.warn('[参数值] 未知的来源类型:', '${config.sourceType}')\n`;
        }

        code += this.generateTransformStepsCode(config.transforms, {
            varName,
            indent,
            eventVarName,
            storeVarName,
            indexSuffix
        });

        return code;
    }

    /**
     * 生成参数转换步骤代码
     * 转换在原始来源值解析后执行，失败时保留上一步结果并输出日志。
     */
    private static generateTransformStepsCode(
        transforms: ParameterTransformStep[] | undefined,
        options: {
            varName: string;
            indent: string;
            eventVarName: string;
            storeVarName: string;
            indexSuffix: string;
        }
    ): string {
        const steps = Array.isArray(transforms)
            ? transforms.filter((step) => step && typeof step === 'object' && step.type)
            : [];

        if (steps.length === 0) return '';

        const { varName, indent, eventVarName, storeVarName, indexSuffix } = options;
        const safeSteps = JSON.stringify(steps);
        const suffix = `${indexSuffix}_${varName}`.replace(/[^a-zA-Z0-9_$]/g, '_');
        const stepsVar = `paramTransforms${suffix}`;
        const stepVar = `paramTransformStep${suffix}`;
        const readPathFn = `readTransformPath${suffix}`;
        const templateFn = `renderTransformTemplate${suffix}`;
        const expressionContextFn = `getTransformExpressionContext${suffix}`;

        let code = '';

        code += `${indent}const ${stepsVar} = ${safeSteps}\n`;
        code += `${indent}const ${readPathFn} = (target, path) => {\n`;
        code += `${indent}  if (target === null || target === undefined) return undefined\n`;
        code += `${indent}  const parts = String(path || '').split('.').filter(Boolean)\n`;
        code += `${indent}  if (parts.length === 0) return target\n`;
        code += `${indent}  return parts.reduce((acc, key) => acc === null || acc === undefined ? undefined : acc[key], target)\n`;
        code += `${indent}}\n`;
        code += `${indent}const ${templateFn} = (template) => String(template || '').replace(/\\{\\{\\s*([^}]+)\\s*\\}\\}/g, (_, rawKey) => {\n`;
        code += `${indent}  const key = String(rawKey || '').trim()\n`;
        code += `${indent}  let tokenValue\n`;
        code += `${indent}  if (key === 'value') tokenValue = ${varName}\n`;
        code += `${indent}  else if (key.startsWith('event.')) tokenValue = ${readPathFn}(${eventVarName}, key.slice(6))\n`;
        code += `${indent}  else if (key.startsWith('data.')) tokenValue = ${readPathFn}(${eventVarName}?.data, key.slice(5))\n`;
        code += `${indent}  else if (key.startsWith('meta.')) tokenValue = ${readPathFn}(${eventVarName}?.meta, key.slice(5))\n`;
        code += `${indent}  else tokenValue = ${readPathFn}({ value: ${varName}, event: ${eventVarName}, data: ${eventVarName}?.data, meta: ${eventVarName}?.meta }, key)\n`;
        code += `${indent}  return tokenValue === null || tokenValue === undefined ? '' : String(tokenValue)\n`;
        code += `${indent}})\n`;
        code += `${indent}const ${expressionContextFn} = () => {\n`;
        code += `${indent}  const variableRuntime = window?.__GLRICH_VARIABLE_RUNTIME__ || null\n`;
        code += `${indent}  const variables = {}\n`;
        code += `${indent}  ;(${storeVarName}?.getEditCanvasConfig?.variables || []).forEach(v => {\n`;
        code += `${indent}    const key = v?.ref?.name || v?.name\n`;
        code += `${indent}    if (key) variables[key] = variableRuntime?.getValue ? variableRuntime.getValue({ scope: 'page', name: key }) : v?.value\n`;
        code += `${indent}  })\n`;
        code += `${indent}  const pageParams = window.__GLRICH_RUNTIME__?.getPageParameters?.() || {}\n`;
        code += `${indent}  if (!window.__GLRICH_RUNTIME__?.getPageParameters) (${storeVarName}?.getEditCanvasConfig?.pageParams || []).forEach(p => { if (p?.key) pageParams[p.key] = new URLSearchParams(window.location.search).get(p.key) ?? p.defaultValue })\n`;
        code += `${indent}  const components = ${storeVarName}?.getComponentList || ${storeVarName}?.componentList || []\n`;
        code += `${indent}  return { variables, pageParams, components }\n`;
        code += `${indent}}\n`;
        code += `${indent}${stepsVar}.forEach((${stepVar}, transformIndex) => {\n`;
        code += `${indent}  try {\n`;
        code += `${indent}    if (!${stepVar}?.type) return\n`;
        code += `${indent}    if (${stepVar}.type === 'pick') {\n`;
        code += `${indent}      const path = String(${stepVar}.path || '').trim()\n`;
        code += `${indent}      if (!path || path === 'value') return\n`;
        code += `${indent}      if (path === 'event') ${varName} = ${eventVarName}\n`;
        code += `${indent}      else if (path === 'data') ${varName} = ${eventVarName}?.data\n`;
        code += `${indent}      else if (path === 'meta') ${varName} = ${eventVarName}?.meta\n`;
        code += `${indent}      else if (path.startsWith('value.')) ${varName} = ${readPathFn}(${varName}, path.slice(6))\n`;
        code += `${indent}      else if (path.startsWith('event.')) ${varName} = ${readPathFn}(${eventVarName}, path.slice(6))\n`;
        code += `${indent}      else if (path.startsWith('data.')) ${varName} = ${readPathFn}(${eventVarName}?.data, path.slice(5))\n`;
        code += `${indent}      else if (path.startsWith('meta.')) ${varName} = ${readPathFn}(${eventVarName}?.meta, path.slice(5))\n`;
        code += `${indent}      else ${varName} = ${readPathFn}(${varName}, path)\n`;
        code += `${indent}    } else if (${stepVar}.type === 'numberFormat') {\n`;
        code += `${indent}      const numericValue = Number(${varName})\n`;
        code += `${indent}      if (Number.isFinite(numericValue)) {\n`;
        code += `${indent}        const precision = Math.max(0, Number(${stepVar}.precision ?? 0))\n`;
        code += `${indent}        const factor = Math.pow(10, precision)\n`;
        code += `${indent}        const method = ${stepVar}.method || 'round'\n`;
        code += `${indent}        let formatted = numericValue\n`;
        code += `${indent}        if (method === 'floor') formatted = Math.floor(numericValue * factor) / factor\n`;
        code += `${indent}        else if (method === 'ceil') formatted = Math.ceil(numericValue * factor) / factor\n`;
        code += `${indent}        else formatted = Math.round(numericValue * factor) / factor\n`;
        code += `${indent}        ${varName} = formatted.toFixed(precision)\n`;
        code += `${indent}      }\n`;
        code += `${indent}    } else if (${stepVar}.type === 'math') {\n`;
        code += `${indent}      const numericValue = Number(${varName})\n`;
        code += `${indent}      const operand = Number(${stepVar}.operand ?? 0)\n`;
        code += `${indent}      if (Number.isFinite(numericValue) && Number.isFinite(operand)) {\n`;
        code += `${indent}        if (${stepVar}.operator === 'add') ${varName} = numericValue + operand\n`;
        code += `${indent}        else if (${stepVar}.operator === 'subtract') ${varName} = numericValue - operand\n`;
        code += `${indent}        else if (${stepVar}.operator === 'multiply') ${varName} = numericValue * operand\n`;
        code += `${indent}        else if (${stepVar}.operator === 'divide') ${varName} = operand === 0 ? numericValue : numericValue / operand\n`;
        code += `${indent}      }\n`;
        code += `${indent}    } else if (${stepVar}.type === 'template') {\n`;
        code += `${indent}      ${varName} = ${templateFn}(${stepVar}.template)\n`;
        code += `${indent}    } else if (${stepVar}.type === 'fallback') {\n`;
        code += `${indent}      if (${varName} === null || ${varName} === undefined || ${varName} === '') ${varName} = ${stepVar}.value\n`;
        code += `${indent}    } else if (${stepVar}.type === 'expression') {\n`;
        code += `${indent}      const expression = String(${stepVar}.expression || '').trim()\n`;
        code += `${indent}      if (expression) {\n`;
        code += `${indent}        const ctx = ${expressionContextFn}()\n`;
        code += `${indent}        const fn = new Function('value', 'event', 'data', 'meta', 'variables', 'pageParams', 'components', 'readPath', 'return (' + expression + ')')\n`;
        code += `${indent}        ${varName} = fn(${varName}, ${eventVarName}, ${eventVarName}?.data, ${eventVarName}?.meta, ctx.variables, ctx.pageParams, ctx.components, ${readPathFn})\n`;
        code += `${indent}      }\n`;
        code += `${indent}    }\n`;
        code += `${indent}  } catch (e) {\n`;
        code += `${indent}    console.warn('[参数转换] 转换步骤执行失败:', { step: ${stepVar}, index: transformIndex, value: ${varName}, error: e })\n`;
        code += `${indent}  }\n`;
        code += `${indent}})\n`;

        return code;
    }

    /**
     * 生成事件参数访问代码
     */
    private static generateEventParamAccessCode(
        paramPath: string,
        options: {
            varName: string;
            indent: string;
            eventVarName: string;
        }
    ): string {
        const { varName, indent, eventVarName } = options;
        let code = '';

        if (!paramPath) {
            code += `${indent}let ${varName} = ${eventVarName}\n`;
            return code;
        }

        const parsed = parseEventParamPath(paramPath);

        code += `${indent}let ${varName} = null\n`;
        code += `${indent}try {\n`;

        // 根据解析结果生成访问代码
        if (parsed.path) {
            // 有嵌套路径，如 event.clientX 或 data.name
            if (parsed.root === 'event') {
                // 对于组件事件参数（如 'value'），直接作为 mouseEvent 的属性访问
                // 对于嵌套路径（如 'event.clientX'），访问 mouseEvent 的嵌套属性
                if (parsed.fullPath.startsWith('event.')) {
                    // 嵌套路径，如 'event.clientX'
                    code += `${indent}  ${varName} = ${eventVarName}?.${parsed.path}\n`;
                } else {
                    // 组件事件参数，直接作为 mouseEvent 的属性，如 'value'
                    // 注意：组件事件参数应该直接附加到 mouseEvent 对象上
                    code += `${indent}  ${varName} = ${eventVarName}?.${parsed.path}\n`;
                }
            } else {
                code += `${indent}  ${varName} = ${eventVarName}?.${parsed.fullPath}\n`;
            }
        } else {
            // 没有嵌套路径，直接访问
            code += `${indent}  ${varName} = ${eventVarName}\n`;
        }

        code += `${indent}} catch(e) {\n`;
        code += `${indent}  console.warn('[参数值] 无法获取事件参数:', '${paramPath}', e)\n`;
        code += `${indent}}\n`;

        // 添加调试信息，帮助排查问题
        if (paramPath && !paramPath.startsWith('event.')) {
            code += `${indent}if (${varName} === null || ${varName} === undefined) {\n`;
            code += `${indent}  console.warn('[参数值] 事件参数 "${paramPath}" 未找到，mouseEvent 对象:', ${eventVarName})\n`;
            code += `${indent}}\n`;
        }

        return code;
    }

    /**
     * 生成组件属性访问代码（支持多选，逗号分隔）
     */
    private static generateComponentPropertyAccessCode(
        propertyPath: string,
        options: {
            varName: string;
            indent: string;
            storeVarName: string;
            indexSuffix: string;
        }
    ): string {
        const { varName, indent, storeVarName, indexSuffix } = options;
        let code = '';

        if (!propertyPath) {
            code += `${indent}let ${varName} = null\n`;
            code += `${indent}console.warn('[参数值] 组件属性路径为空')\n`;
            return code;
        }

        // 支持多选：检测是否有逗号分隔的多个路径
        const paths = propertyPath
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean);

        if (paths.length === 0) {
            code += `${indent}let ${varName} = null\n`;
            return code;
        }

        if (paths.length === 1) {
            // 单个属性路径
            try {
                const parsed = parseComponentPropertyPath(paths[0]);
                const sourceCompVar = `sourceComp${indexSuffix}`;

                code += `${indent}let ${varName} = null\n`;
                code += `${indent}// 解析组件属性路径: ${paths[0]} => componentId: ${parsed.componentId}, propertyPath: ${parsed.propertyPath}\n`;
                code += `${indent}try {\n`;
                // 使用 findComponentById 来查找组件（支持容器内组件）
                code += `${indent}  const ${sourceCompVar}Found${indexSuffix} = ${storeVarName}.findComponentById('${parsed.componentId}')\n`;
                code += `${indent}  const ${sourceCompVar} = ${sourceCompVar}Found${indexSuffix}?.component\n`;
                code += `${indent}  if (${sourceCompVar}) {\n`;

                // 处理时间选择器的特殊属性
                if (parsed.propertyPath === '__formatDate__') {
                    code += `${indent}    const dataset${indexSuffix} = ${sourceCompVar}?.option?.dataset\n`;
                    code += `${indent}    const dateType${indexSuffix} = ${sourceCompVar}?.option?.componentInteractEventKey || 'date'\n`;
                    code += `${indent}    const formatDate${indexSuffix} = (ts, type) => {\n`;
                    code += `${indent}      if (!ts) return ''\n`;
                    code += `${indent}      const d = new Date(ts)\n`;
                    code += `${indent}      const y = d.getFullYear()\n`;
                    code += `${indent}      const m = String(d.getMonth() + 1).padStart(2, '0')\n`;
                    code += `${indent}      const day = String(d.getDate()).padStart(2, '0')\n`;
                    code += `${indent}      const h = String(d.getHours()).padStart(2, '0')\n`;
                    code += `${indent}      const min = String(d.getMinutes()).padStart(2, '0')\n`;
                    code += `${indent}      const s = String(d.getSeconds()).padStart(2, '0')\n`;
                    code += `${indent}      if (type === 'year' || type === 'yearrange') return y + ''\n`;
                    code += `${indent}      if (type === 'month' || type === 'monthrange') return y + '-' + m\n`;
                    code += `${indent}      if (type === 'quarter' || type === 'quarterrange') return y + '-Q' + Math.ceil((d.getMonth() + 1) / 3)\n`;
                    code += `${indent}      if (type === 'datetime' || type === 'datetimerange') return y + '-' + m + '-' + day + ' ' + h + ':' + min + ':' + s\n`;
                    code += `${indent}      return y + '-' + m + '-' + day\n`;
                    code += `${indent}    }\n`;
                    code += `${indent}    if (Array.isArray(dataset${indexSuffix})) {\n`;
                    code += `${indent}      ${varName} = formatDate${indexSuffix}(dataset${indexSuffix}[0], dateType${indexSuffix})\n`;
                    code += `${indent}    } else if (dataset${indexSuffix}) {\n`;
                    code += `${indent}      ${varName} = formatDate${indexSuffix}(dataset${indexSuffix}, dateType${indexSuffix})\n`;
                    code += `${indent}    }\n`;
                } else if (parsed.propertyPath === '__formatStartDate__') {
                    code += `${indent}    const dataset${indexSuffix} = ${sourceCompVar}?.option?.dataset\n`;
                    code += `${indent}    const dateType${indexSuffix} = ${sourceCompVar}?.option?.componentInteractEventKey || 'date'\n`;
                    code += `${indent}    const formatDate${indexSuffix} = (ts, type) => {\n`;
                    code += `${indent}      if (!ts) return ''\n`;
                    code += `${indent}      const d = new Date(ts)\n`;
                    code += `${indent}      const y = d.getFullYear()\n`;
                    code += `${indent}      const m = String(d.getMonth() + 1).padStart(2, '0')\n`;
                    code += `${indent}      const day = String(d.getDate()).padStart(2, '0')\n`;
                    code += `${indent}      const h = String(d.getHours()).padStart(2, '0')\n`;
                    code += `${indent}      const min = String(d.getMinutes()).padStart(2, '0')\n`;
                    code += `${indent}      const s = String(d.getSeconds()).padStart(2, '0')\n`;
                    code += `${indent}      if (type === 'year' || type === 'yearrange') return y + ''\n`;
                    code += `${indent}      if (type === 'month' || type === 'monthrange') return y + '-' + m\n`;
                    code += `${indent}      if (type === 'quarter' || type === 'quarterrange') return y + '-Q' + Math.ceil((d.getMonth() + 1) / 3)\n`;
                    code += `${indent}      if (type === 'datetime' || type === 'datetimerange') return y + '-' + m + '-' + day + ' ' + h + ':' + min + ':' + s\n`;
                    code += `${indent}      return y + '-' + m + '-' + day\n`;
                    code += `${indent}    }\n`;
                    code += `${indent}    if (Array.isArray(dataset${indexSuffix}) && dataset${indexSuffix}[0]) {\n`;
                    code += `${indent}      ${varName} = formatDate${indexSuffix}(dataset${indexSuffix}[0], dateType${indexSuffix})\n`;
                    code += `${indent}    } else if (dataset${indexSuffix}) {\n`;
                    code += `${indent}      ${varName} = formatDate${indexSuffix}(dataset${indexSuffix}, dateType${indexSuffix})\n`;
                    code += `${indent}    }\n`;
                } else if (parsed.propertyPath === '__formatEndDate__') {
                    code += `${indent}    const dataset${indexSuffix} = ${sourceCompVar}?.option?.dataset\n`;
                    code += `${indent}    const dateType${indexSuffix} = ${sourceCompVar}?.option?.componentInteractEventKey || 'date'\n`;
                    code += `${indent}    const formatDate${indexSuffix} = (ts, type) => {\n`;
                    code += `${indent}      if (!ts) return ''\n`;
                    code += `${indent}      const d = new Date(ts)\n`;
                    code += `${indent}      const y = d.getFullYear()\n`;
                    code += `${indent}      const m = String(d.getMonth() + 1).padStart(2, '0')\n`;
                    code += `${indent}      const day = String(d.getDate()).padStart(2, '0')\n`;
                    code += `${indent}      const h = String(d.getHours()).padStart(2, '0')\n`;
                    code += `${indent}      const min = String(d.getMinutes()).padStart(2, '0')\n`;
                    code += `${indent}      const s = String(d.getSeconds()).padStart(2, '0')\n`;
                    code += `${indent}      if (type === 'year' || type === 'yearrange') return y + ''\n`;
                    code += `${indent}      if (type === 'month' || type === 'monthrange') return y + '-' + m\n`;
                    code += `${indent}      if (type === 'quarter' || type === 'quarterrange') return y + '-Q' + Math.ceil((d.getMonth() + 1) / 3)\n`;
                    code += `${indent}      if (type === 'datetime' || type === 'datetimerange') return y + '-' + m + '-' + day + ' ' + h + ':' + min + ':' + s\n`;
                    code += `${indent}      return y + '-' + m + '-' + day\n`;
                    code += `${indent}    }\n`;
                    code += `${indent}    if (Array.isArray(dataset${indexSuffix}) && dataset${indexSuffix}[1]) {\n`;
                    code += `${indent}      ${varName} = formatDate${indexSuffix}(dataset${indexSuffix}[1], dateType${indexSuffix})\n`;
                    code += `${indent}    }\n`;
                } else if (parsed.propertyPath === '__startTimestamp__') {
                    code += `${indent}    const dataset${indexSuffix} = ${sourceCompVar}?.option?.dataset\n`;
                    code += `${indent}    if (Array.isArray(dataset${indexSuffix})) {\n`;
                    code += `${indent}      ${varName} = dataset${indexSuffix}[0]\n`;
                    code += `${indent}    } else {\n`;
                    code += `${indent}      ${varName} = dataset${indexSuffix}\n`;
                    code += `${indent}    }\n`;
                } else if (parsed.propertyPath === '__endTimestamp__') {
                    code += `${indent}    const dataset${indexSuffix} = ${sourceCompVar}?.option?.dataset\n`;
                    code += `${indent}    if (Array.isArray(dataset${indexSuffix})) {\n`;
                    code += `${indent}      ${varName} = dataset${indexSuffix}[1]\n`;
                    code += `${indent}    }\n`;
                } else if (parsed.propertyPath === '__selectLabel__') {
                    // 下拉选择器：根据选中值查找对应的标签
                    code += `${indent}    const selectValue${indexSuffix} = ${sourceCompVar}?.option?.selectValue\n`;
                    code += `${indent}    const dataset${indexSuffix} = ${sourceCompVar}?.option?.dataset || []\n`;
                    code += `${indent}    const selectedItem${indexSuffix} = dataset${indexSuffix}.find(item => item.value === selectValue${indexSuffix})\n`;
                    code += `${indent}    ${varName} = selectedItem${indexSuffix}?.label || ''\n`;
                } else if (parsed.propertyPath) {
                    code += `${indent}    ${varName} = ${sourceCompVar}?.${parsed.propertyPath}\n`;
                } else {
                    code += `${indent}    ${varName} = ${sourceCompVar}\n`;
                }

                code += `${indent}  } else {\n`;
                code += `${indent}    console.warn('[参数值] 源组件不存在:', '${parsed.componentId}', '原始路径:', '${paths[0]}', '请检查组件是否已删除或重新配置事件')\n`;
                code += `${indent}  }\n`;
                code += `${indent}} catch(e) {\n`;
                code += `${indent}  console.warn('[参数值] 无法获取组件属性:', '${paths[0]}', e)\n`;
                code += `${indent}}\n`;
            } catch (error) {
                code += `${indent}let ${varName} = null\n`;
                code += `${indent}console.error('[参数值] 组件属性路径格式错误:', '${paths[0]}')\n`;
            }
        } else {
            // 多个属性路径：尝试获取第一个有效值
            code += `${indent}let ${varName} = null\n`;
            code += `${indent}// 尝试从多个组件属性中获取值（取第一个有效值）\n`;

            paths.forEach((path, pathIndex) => {
                try {
                    const parsed = parseComponentPropertyPath(path);
                    const sourceCompVar = `sourceComp${indexSuffix}_${pathIndex}`;
                    const tempVar = `tempValue${indexSuffix}_${pathIndex}`;

                    code += `${indent}if (${varName} === null || ${varName} === undefined) {\n`;
                    code += `${indent}  try {\n`;
                    // 使用 findComponentById 来查找组件（支持容器内组件）
                    code += `${indent}    const ${sourceCompVar}Found = ${storeVarName}.findComponentById('${parsed.componentId}')\n`;
                    code += `${indent}    const ${sourceCompVar} = ${sourceCompVar}Found?.component\n`;
                    code += `${indent}    if (${sourceCompVar}) {\n`;

                    if (parsed.propertyPath) {
                        code += `${indent}      const ${tempVar} = ${sourceCompVar}?.${parsed.propertyPath}\n`;
                    } else {
                        code += `${indent}      const ${tempVar} = ${sourceCompVar}\n`;
                    }

                    code += `${indent}      if (${tempVar} !== null && ${tempVar} !== undefined) {\n`;
                    code += `${indent}        ${varName} = ${tempVar}\n`;
                    code += `${indent}      }\n`;
                    code += `${indent}    }\n`;
                    code += `${indent}  } catch(e) {\n`;
                    code += `${indent}    console.warn('[参数值] 无法获取组件属性:', '${path}', e)\n`;
                    code += `${indent}  }\n`;
                    code += `${indent}}\n`;
                } catch (error) {
                    code += `${indent}// 跳过无效路径: ${path}\n`;
                }
            });

            code += `${indent}if (${varName} === null || ${varName} === undefined) {\n`;
            code += `${indent}  console.warn('[参数值] 所有组件属性都无法获取有效值:', '${propertyPath}')\n`;
            code += `${indent}}\n`;
        }

        return code;
    }

    /**
     * 生成页面参数访问代码（从 URL query 获取）
     */
    private static generatePageParamAccessCode(
        paramKey: string,
        options: {
            varName: string;
            indent: string;
            storeVarName: string;
            indexSuffix: string;
        }
    ): string {
        const { varName, indent, storeVarName, indexSuffix } = options;
        let code = '';

        if (!paramKey) {
            code += `${indent}let ${varName} = null\n`;
            code += `${indent}console.warn('[参数值] 页面参数名为空')\n`;
            return code;
        }

        code += `${indent}let ${varName} = null\n`;
        code += `${indent}try {\n`;
        code += `${indent}  const urlParams${indexSuffix} = new URLSearchParams(window.location.search)\n`;
        code += `${indent}  ${varName} = urlParams${indexSuffix}.get('${paramKey}')\n`;
        code += `${indent}  // 如果 URL 中没有该参数，尝试从页面配置中获取默认值\n`;
        code += `${indent}  if (window.__GLRICH_RUNTIME__?.getPageParameter) {\n`;
        code += `${indent}    ${varName} = window.__GLRICH_RUNTIME__.getPageParameter(${JSON.stringify(paramKey)})\n`;
        code += `${indent}  } else if (${varName} === null) {\n`;
        code += `${indent}    const pageParams${indexSuffix} = ${storeVarName}?.getEditCanvasConfig?.pageParams || []\n`;
        code += `${indent}    const paramDef${indexSuffix} = pageParams${indexSuffix}.find(p => p.key === '${paramKey}')\n`;
        code += `${indent}    if (paramDef${indexSuffix}?.defaultValue !== undefined) {\n`;
        code += `${indent}      ${varName} = paramDef${indexSuffix}.defaultValue\n`;
        code += `${indent}    }\n`;
        code += `${indent}  }\n`;
        code += `${indent}} catch(e) {\n`;
        code += `${indent}  console.warn('[参数值] 无法获取页面参数:', '${paramKey}', e)\n`;
        code += `${indent}}\n`;

        return code;
    }

    /**
     * 生成变量访问代码
     */
    private static generateVariableAccessCode(
        variableName: string,
        options: {
            varName: string;
            indent: string;
            storeVarName: string;
            indexSuffix: string;
        }
    ): string {
        const { varName, indent, storeVarName, indexSuffix } = options;
        const safeName = JSON.stringify(variableName || '');
        let code = '';

        code += `${indent}let ${varName} = null\n`;
        code += `${indent}try {\n`;
        code += `${indent}  const variableName${indexSuffix} = ${safeName}\n`;
        code += `${indent}  const runtimeApi${indexSuffix} = ${storeVarName}?.__glrichRuntime || window?.__GLRICH_RUNTIME__ || null\n`;
        code += `${indent}  const variableRuntime${indexSuffix} = window?.__GLRICH_VARIABLE_RUNTIME__ || null\n`;
        code += `${indent}  if (variableRuntime${indexSuffix}?.getValue) {\n`;
        code += `${indent}    ${varName} = variableRuntime${indexSuffix}.getValue({ scope: 'page', name: variableName${indexSuffix} })\n`;
        code += `${indent}  }\n`;
        code += `${indent}  if ((${varName} === null || ${varName} === undefined) && runtimeApi${indexSuffix}?.getVariable) {\n`;
        code += `${indent}    ${varName} = runtimeApi${indexSuffix}.getVariable(variableName${indexSuffix})\n`;
        code += `${indent}  }\n`;
        code += `${indent}  if (${varName} === null || ${varName} === undefined) {\n`;
        code += `${indent}    const canvasVariables${indexSuffix} = ${storeVarName}?.getEditCanvasConfig?.variables || []\n`;
        code += `${indent}    const variableDef${indexSuffix} = canvasVariables${indexSuffix}.find(v => v?.ref?.name === variableName${indexSuffix} || v?.name === variableName${indexSuffix})\n`;
        code += `${indent}    ${varName} = variableDef${indexSuffix}?.value\n`;
        code += `${indent}  }\n`;
        code += `${indent}} catch(e) {\n`;
        code += `${indent}  console.warn('[参数值] 无法获取变量:', ${safeName}, e)\n`;
        code += `${indent}}\n`;

        return code;
    }

    /**
     * 生成表达式访问代码
     */
    private static generateExpressionAccessCode(
        expression: string,
        options: {
            varName: string;
            indent: string;
            eventVarName: string;
            storeVarName: string;
            indexSuffix: string;
        }
    ): string {
        const { varName, indent, eventVarName, storeVarName, indexSuffix } = options;
        const safeExpression = JSON.stringify(expression || '');
        let code = '';

        code += `${indent}let ${varName} = null\n`;
        code += `${indent}try {\n`;
        code += `${indent}  const expression${indexSuffix} = ${safeExpression}\n`;
        code += `${indent}  const variableRuntime${indexSuffix} = window?.__GLRICH_VARIABLE_RUNTIME__ || null\n`;
        code += `${indent}  const variables${indexSuffix} = {}\n`;
        code += `${indent}  ;(${storeVarName}?.getEditCanvasConfig?.variables || []).forEach(v => {\n`;
        code += `${indent}    const key = v?.ref?.name || v?.name\n`;
        code += `${indent}    if (key) variables${indexSuffix}[key] = variableRuntime${indexSuffix}?.getValue ? variableRuntime${indexSuffix}.getValue({ scope: 'page', name: key }) : v?.value\n`;
        code += `${indent}  })\n`;
        code += `${indent}  const pageParams${indexSuffix} = window.__GLRICH_RUNTIME__?.getPageParameters?.() || {}\n`;
        code += `${indent}  if (!window.__GLRICH_RUNTIME__?.getPageParameters) (${storeVarName}?.getEditCanvasConfig?.pageParams || []).forEach(p => { if (p?.key) pageParams${indexSuffix}[p.key] = new URLSearchParams(window.location.search).get(p.key) ?? p.defaultValue })\n`;
        code += `${indent}  const fn${indexSuffix} = new Function('event', 'variables', 'pageParams', 'components', 'return (' + expression${indexSuffix} + ')')\n`;
        code += `${indent}  ${varName} = fn${indexSuffix}(${eventVarName}, variables${indexSuffix}, pageParams${indexSuffix}, ${storeVarName}?.getComponentList || [])\n`;
        code += `${indent}} catch(e) {\n`;
        code += `${indent}  console.warn('[参数值] 表达式执行失败:', ${safeExpression}, e)\n`;
        code += `${indent}}\n`;

        return code;
    }

    /**
     * 生成参数映射的代码（用于数据刷新操作）
     * @param mappings 参数映射列表
     * @param context 代码生成上下文
     */
    static generateParamMappingsCode(
        mappings: Array<{
            paramKey: string;
            sourceType: 'event' | 'component' | 'static' | 'pageParam' | 'variable' | 'expression';
            sourceValue: string;
            transforms?: ParameterTransformStep[];
        }>,
        context: {
            indent: string;
            eventVarName?: string;
            storeVarName?: string;
            resultVarName?: string;
        }
    ): string {
        const {
            indent,
            eventVarName = 'mouseEvent',
            storeVarName = 'chartEditStore',
            resultVarName = 'paramValues'
        } = context;

        let code = '';

        if (!mappings || mappings.length === 0) {
            code += `${indent}const ${resultVarName} = {}\n`;
            return code;
        }

        code += `${indent}const ${resultVarName} = {}\n`;

        mappings.forEach((mapping, index) => {
            if (!mapping.paramKey) {
                code += `${indent}// 跳过：参数名为空\n`;
                return;
            }

            const valueVarName = `paramValue_${index}`;
            const valueConfig: ParameterValueConfig = {
                sourceType: mapping.sourceType,
                sourceValue: mapping.sourceValue,
                transforms: mapping.transforms
            };

            // 生成获取值的代码
            const valueCode = this.generateValueAccessCode(valueConfig, {
                varName: valueVarName,
                indent,
                eventVarName,
                storeVarName,
                indexSuffix: `_${index}`
            });

            code += `\n${indent}// 参数映射 ${index + 1}: ${mapping.paramKey}\n`;
            code += valueCode;
            code += `${indent}if (${valueVarName} !== null && ${valueVarName} !== undefined) {\n`;
            code += `${indent}  ${resultVarName}['${mapping.paramKey}'] = ${valueVarName}\n`;
            code += `${indent}}\n`;
        });

        return code;
    }

    /**
     * 生成设置组件值的代码（用于 setValue 操作）
     */
    static generateSetComponentValueCode(
        targetComponentId: string,
        valueConfig: ParameterValueConfig,
        context: {
            indent: string;
            eventVarName?: string;
            storeVarName?: string;
            indexSuffix?: string;
        }
    ): string {
        const { indent, eventVarName = 'mouseEvent', storeVarName = 'chartEditStore', indexSuffix = '' } = context;

        const targetCompVar = `targetComp${indexSuffix}`;
        const valueVar = `valueToSet${indexSuffix}`;
        const runtimeVar = `glrichRuntime${indexSuffix}`;
        const runtimeUpdatedVar = `runtimeUpdated${indexSuffix}`;
        const collectIdsVar = `collectComponentIds${indexSuffix}`;
        const availableListVar = `availableComponents${indexSuffix}`;
        const targetId = JSON.stringify(targetComponentId);

        let code = '';

        const valueCode = this.generateValueAccessCode(valueConfig, {
            varName: valueVar,
            indent,
            eventVarName,
            storeVarName,
            indexSuffix
        });
        code += valueCode;

        code += `${indent}if (${valueVar} !== null && ${valueVar} !== undefined) {\n`;
        code += `${indent}  const ${runtimeVar} = ${storeVarName}?.__glrichRuntime || window?.__GLRICH_RUNTIME__ || null\n`;
        code += `${indent}  let ${runtimeUpdatedVar} = false\n`;
        code += `${indent}  try {\n`;
        code += `${indent}    if (${runtimeVar}?.setCurrentValue) {\n`;
        code += `${indent}      ${runtimeUpdatedVar} = !!${runtimeVar}.setCurrentValue(${targetId}, ${valueVar}, { source: 'blueprint-setValue', forceEmit: true })\n`;
        code += `${indent}    }\n`;
        code += `${indent}  } catch (e) {\n`;
        code += `${indent}    console.warn('[setValue] runtime write failed; fallback to config:', ${targetId}, e)\n`;
        code += `${indent}  }\n`;
        code += `${indent}  if (${runtimeUpdatedVar}) {\n`;
        code += `${indent}    console.log('[setValue] runtime write success:', ${targetId}, ${valueVar})\n`;
        code += `${indent}  } else {\n`;
        code += `${indent}    const ${targetCompVar}Found${indexSuffix} = ${storeVarName}?.findComponentById?.(${targetId})\n`;
        code += `${indent}    const ${targetCompVar} = ${targetCompVar}Found${indexSuffix}?.component\n`;
        code += `${indent}    if (${targetCompVar}) {\n`;
        code += `${indent}      const chartKey = ${targetCompVar}.chartConfig?.chartKey || ''\n`;
        code += `\n`;

        code += `${indent}      if (chartKey.includes('Text')) {\n`;
        code += `${indent}        ${targetCompVar}.option.dataset = String(${valueVar})\n`;
        code += `${indent}        console.log('[setValue] text component:', ${targetId}, ${valueVar})\n`;
        code += `${indent}      }\n`;

        code += `${indent}      else if (chartKey.includes('Button')) {\n`;
        code += `${indent}        ${targetCompVar}.option.label = String(${valueVar})\n`;
        code += `${indent}        console.log('[setValue] button component:', ${targetId}, ${valueVar})\n`;
        code += `${indent}      }\n`;

        code += `${indent}      else if (chartKey.includes('Input') && !chartKey.includes('Button')) {\n`;
        code += `${indent}        ${targetCompVar}.option.value = String(${valueVar})\n`;
        code += `${indent}        console.log('[setValue] input component:', ${targetId}, ${valueVar})\n`;
        code += `${indent}      }\n`;

        code += `${indent}      else if (chartKey.includes('Select')) {\n`;
        code += `${indent}        if (!${targetCompVar}.option.value) {\n`;
        code += `${indent}          ${targetCompVar}.option.value = {}\n`;
        code += `${indent}        }\n`;
        code += `${indent}        ${targetCompVar}.option.value.selectValue = ${valueVar}\n`;
        code += `${indent}        console.log('[setValue] select component:', ${targetId}, ${valueVar})\n`;
        code += `${indent}      }\n`;

        code += `${indent}      else {\n`;
        code += `${indent}        if (!${targetCompVar}.option.value) {\n`;
        code += `${indent}          ${targetCompVar}.option.value = ''\n`;
        code += `${indent}        }\n`;
        code += `${indent}        ${targetCompVar}.option.value = String(${valueVar})\n`;
        code += `${indent}        console.log('[setValue] generic component:', ${targetId}, ${valueVar})\n`;
        code += `${indent}      }\n`;
        code += `${indent}    } else {\n`;
        code += `${indent}      const ${collectIdsVar} = (items = []) => {\n`;
        code += `${indent}        const result = []\n`;
        code += `${indent}        const walk = (list = []) => list.forEach((item) => {\n`;
        code += `${indent}          if (!item) return\n`;
        code += `${indent}          if (item.id) result.push(item.id)\n`;
        code += `${indent}          if (Array.isArray(item.childrenList)) walk(item.childrenList)\n`;
        code += `${indent}          if (Array.isArray(item.groupList)) walk(item.groupList)\n`;
        code += `${indent}        })\n`;
        code += `${indent}        walk(items)\n`;
        code += `${indent}        return result\n`;
        code += `${indent}      }\n`;
        code += `${indent}      const ${availableListVar} = Array.isArray(${storeVarName}?.componentList) ? ${storeVarName}.componentList : (Array.isArray(${storeVarName}?.getComponentList) ? ${storeVarName}.getComponentList : [])\n`;
        code += `${indent}      console.error('[setValue] target 2D component not found:', {\n`;
        code += `${indent}        targetComponentId: ${targetId},\n`;
        code += `${indent}        sourceComponentId: typeof sourceComponentId !== 'undefined' ? sourceComponentId : '',\n`;
        code += `${indent}        w3dEventComponentId: ${eventVarName}?.componentId,\n`;
        code += `${indent}        availableComponentIds: ${collectIdsVar}(${availableListVar})\n`;
        code += `${indent}      })\n`;
        code += `${indent}    }\n`;
        code += `${indent}  }\n`;
        code += `${indent}} else {\n`;
        code += `${indent}  console.warn('[setValue] value is null or undefined')\n`;
        code += `${indent}}\n`;

        return code;
    }
}
