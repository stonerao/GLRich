/**
 * 数据刷新动作代码生成器
 */

import type { CodeGeneratorContext, DataActionConfig, ParamMapping } from './types.js';
import { normalizeOperator } from './utils.js';
import { ParameterValueCodeGenerator } from '../parameters/generator.js';

function generateSimpleRefreshCode(
    targetComponentId: string,
    indent: string,
    varSuffix: string,
    eventIndex: number
): string {
    const targetId = JSON.stringify(targetComponentId);
    let code = '';

    code += `${indent}// 通过 chartEditStore 获取目标组件配置\n`;
    code += `${indent}const request${varSuffix} = chartEditStore?.findComponentById(${targetId})?.component?.request\n`;
    code += `${indent}const mode${varSuffix} = Number(request${varSuffix}?.requestDataType)\n`;
    code += `${indent}const key${varSuffix} = mode${varSuffix} === 3 ? 'dataModelConfig' : mode${varSuffix} === 4 ? 'dataAccessConfig' : null\n`;
    code += `${indent}if (key${varSuffix}) {\n`;
    code += `${indent}  const config = request${varSuffix}[key${varSuffix}] ?? (request${varSuffix}[key${varSuffix}] = {})\n`;
    code += `${indent}  config.refreshTimestamp = Math.max(Date.now(), (Number(config.refreshTimestamp) || 0) + 1)\n`;
    code += `${indent}} else {\n`;
    code += `${indent}  console.error('[事件${eventIndex + 1}] 目标组件未配置数据模型或数据接入:', ${targetId})\n`;
    code += `${indent}}\n`;

    return code;
}

function generateFiltersCode(paramMappings: ParamMapping[], indent: string, varSuffix: string): string {
    let code = '';

    code += `${indent}    const newFilters${varSuffix} = []\n`;
    code += `${indent}    const clearedFields${varSuffix} = new Set()\n`;
    code += `${indent}    const clearValuesMap${varSuffix} = {\n`;
    paramMappings.forEach((mapping: ParamMapping, index: number) => {
        const clearValues = mapping.clearValues || ['', '全部', 'all'];
        code += `${indent}      '${mapping.paramKey || ''}': ${JSON.stringify(clearValues)}${index < paramMappings.length - 1 ? ',' : ''}\n`;
    });
    code += `${indent}    }\n`;
    code += `${indent}    const operatorMap${varSuffix} = {\n`;
    paramMappings.forEach((mapping: ParamMapping, index: number) => {
        const operator = normalizeOperator(mapping.operator || 'EQ');
        code += `${indent}      '${mapping.paramKey || ''}': '${operator}'${index < paramMappings.length - 1 ? ',' : ''}\n`;
    });
    code += `${indent}    }\n`;
    code += `${indent}    Object.entries(paramValues${varSuffix} || {}).forEach(([field, value]) => {\n`;
    code += `${indent}      const clearValues = clearValuesMap${varSuffix}[field] || ['', '全部', 'all']\n`;
    code += `${indent}      const operator = operatorMap${varSuffix}[field] || 'EQ'\n`;
    code += `${indent}      const strValue = String(value ?? '')\n`;
    code += `${indent}      const isClearValue = clearValues.some((item) => String(item) === strValue)\n`;
    code += `${indent}      if (isClearValue) {\n`;
    code += `${indent}        clearedFields${varSuffix}.add(field)\n`;
    code += `${indent}      } else if (value !== null && value !== undefined) {\n`;
    code += `${indent}        newFilters${varSuffix}.push({ field, operator, value })\n`;
    code += `${indent}      }\n`;
    code += `${indent}    })\n`;
    code += `${indent}    const existingFilters${varSuffix} = dataModelConfig${varSuffix}.filters || []\n`;
    code += `${indent}    const newFieldSet${varSuffix} = new Set(newFilters${varSuffix}.map((item) => item.field))\n`;
    code += `${indent}    const mergedFilters${varSuffix} = existingFilters${varSuffix}\n`;
    code += `${indent}      .filter((item) => !newFieldSet${varSuffix}.has(item.field) && !clearedFields${varSuffix}.has(item.field))\n`;
    code += `${indent}      .concat(newFilters${varSuffix})\n`;
    code += `${indent}    dataModelConfig${varSuffix}.filters = mergedFilters${varSuffix}\n`;
    code += `${indent}    dataModelConfig${varSuffix}.refreshTimestamp = Date.now()\n`;

    return code;
}

function generateDynamicParamsCode(indent: string, varSuffix: string): string {
    let code = '';
    code += `${indent}    if (!dataModelConfig${varSuffix}.dynamicParams) {\n`;
    code += `${indent}      dataModelConfig${varSuffix}.dynamicParams = {}\n`;
    code += `${indent}    }\n`;
    code += `${indent}    Object.assign(dataModelConfig${varSuffix}.dynamicParams, paramValues${varSuffix})\n`;
    code += `${indent}    dataModelConfig${varSuffix}.refreshTimestamp = Date.now()\n`;
    return code;
}

function generateParametersCode(indent: string, varSuffix: string): string {
    let code = '';
    code += `${indent}    const modelType${varSuffix} = dataModelConfig${varSuffix}?.modelType\n`;
    code += `${indent}    const isSqlModel${varSuffix} = modelType${varSuffix} === 'SQL'\n`;
    code += `${indent}    if (isSqlModel${varSuffix}) {\n`;
    code += `${indent}      const sqlOptions${varSuffix} = dataModelConfig${varSuffix}?.sqlParameterOptions\n`;
    code += `${indent}      if (Array.isArray(sqlOptions${varSuffix}) && sqlOptions${varSuffix}.length > 0) {\n`;
    code += `${indent}        const allowedKeys${varSuffix} = new Set(sqlOptions${varSuffix}.map((item) => item?.name).filter(Boolean))\n`;
    code += `${indent}        const filteredParams${varSuffix} = {}\n`;
    code += `${indent}        Object.entries(paramValues${varSuffix} || {}).forEach(([key, value]) => {\n`;
    code += `${indent}          if (allowedKeys${varSuffix}.has(key)) filteredParams${varSuffix}[key] = value\n`;
    code += `${indent}        })\n`;
    code += `${indent}        dataModelConfig${varSuffix}.parameters = { ...(dataModelConfig${varSuffix}.parameters || {}), ...filteredParams${varSuffix} }\n`;
    code += `${indent}      }\n`;
    code += `${indent}      dataModelConfig${varSuffix}.refreshTimestamp = Date.now()\n`;
    code += `${indent}    } else {\n`;
    code += `${indent}      dataModelConfig${varSuffix}.parameters = { ...(dataModelConfig${varSuffix}.parameters || {}), ...paramValues${varSuffix} }\n`;
    code += `${indent}      dataModelConfig${varSuffix}.refreshTimestamp = Date.now()\n`;
    code += `${indent}    }\n`;
    return code;
}

export function generateDataActionCode(
    targetComponents: string[],
    actionConfig: DataActionConfig,
    context: CodeGeneratorContext
): string {
    const { indent, varSuffix, eventIndex } = context;
    const eventVarName = context.eventVarName || 'mouseEvent';
    const targetComponentId = targetComponents[0] || '';
    const paramMappings = actionConfig.paramMappings || [];
    const targetParamType = actionConfig.targetParamType || 'parameters';

    let code = `${indent}// 数据刷新\n`;

    if (!targetComponentId) {
        code += `${indent}console.error('[事件${eventIndex + 1}] 未配置目标组件')\n`;
        return code;
    }

    if (paramMappings.length === 0) {
        code += generateSimpleRefreshCode(targetComponentId, indent, varSuffix, eventIndex);
        return code;
    }

    code += `${indent}// 通过 chartEditStore 获取目标组件配置\n`;
    code += `${indent}const targetComp${varSuffix}Found = chartEditStore?.findComponentById('${targetComponentId}')\n`;
    code += `${indent}const targetComp${varSuffix} = targetComp${varSuffix}Found?.component\n`;
    code += `${indent}if (targetComp${varSuffix}) {\n`;

    const mappingsCode = ParameterValueCodeGenerator.generateParamMappingsCode(paramMappings, {
        indent: `${indent}  `,
        eventVarName,
        storeVarName: 'chartEditStore',
        resultVarName: `paramValues${varSuffix}`
    });
    code += mappingsCode;
    code += `${indent}  \n`;

    code += `${indent}  if (targetComp${varSuffix}?.request?.dataModelConfig) {\n`;
    code += `${indent}    const dataModelConfig${varSuffix} = targetComp${varSuffix}.request.dataModelConfig\n`;
    if (targetParamType === 'filters') {
        code += generateFiltersCode(paramMappings, indent, varSuffix);
    } else if (targetParamType === 'dynamicParams') {
        code += generateDynamicParamsCode(indent, varSuffix);
    } else {
        code += generateParametersCode(indent, varSuffix);
    }
    code += `${indent}  } else if (targetComp${varSuffix}?.request?.dataAccessConfig) {\n`;
    code += `${indent}    const dataAccessConfig${varSuffix} = targetComp${varSuffix}.request.dataAccessConfig\n`;
    code += `${indent}    dataAccessConfig${varSuffix}.parameters = { ...(dataAccessConfig${varSuffix}.parameters || {}), ...paramValues${varSuffix} }\n`;
    code += `${indent}    dataAccessConfig${varSuffix}.refreshTimestamp = Date.now()\n`;
    code += `${indent}  } else {\n`;
    code += `${indent}    console.error('[事件${eventIndex + 1}] 目标组件不是数据模型或数据接入类型:', '${targetComponentId}')\n`;
    code += `${indent}  }\n`;
    code += `${indent}} else {\n`;
    code += `${indent}  console.error('[事件${eventIndex + 1}] 无法获取目标组件:', '${targetComponentId}')\n`;
    code += `${indent}}\n`;

    return code;
}
