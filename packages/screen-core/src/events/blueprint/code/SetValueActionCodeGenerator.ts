/**
 * 设置值动作代码生成器
 * 从 VisualEventConfig/index.vue 中提取，保持原有逻辑不变
 */

import type { CodeGeneratorContext, SetValueActionConfig } from './types.js';
import { ParameterValueCodeGenerator } from '../parameters/generator.js';

/**
 * 生成设置值动作代码
 */
export function generateSetValueActionCode(
    targetComponents: string[],
    actionConfig: SetValueActionConfig,
    context: CodeGeneratorContext
): string {
    const { indent, varSuffix } = context;
    const eventVarName = context.eventVarName || 'mouseEvent';
    const targetType = actionConfig.targetType || 'componentValue';
    const targetVariableName = String(actionConfig.targetVariableName || '').trim();
    const targetVariableMode = actionConfig.targetVariableMode || 'value';
    const shouldUseUpstreamW3DOutput = !!context.w3dBranchHasEventOutput && actionConfig.sourceMode !== 'custom';

    let code = `${indent}// 设置组件值\n`;

    // 构建参数值配置（统一格式）
    const valueConfig = {
        sourceType: shouldUseUpstreamW3DOutput ? 'event' : actionConfig.sourceType || 'event',
        sourceValue: shouldUseUpstreamW3DOutput || actionConfig.sourceValue === undefined ? 'value' : actionConfig.sourceValue,
        transforms: shouldUseUpstreamW3DOutput ? [] : actionConfig.transforms || []
    };

    if (targetType === 'sharedVariable' && targetVariableName && targetVariableMode === 'value' &&
        actionConfig.validateVariableType && (valueConfig.sourceType === 'variable' || valueConfig.sourceType === 'event')) {
        const runtime = `typedVariableApi${varSuffix}`;
        const source = JSON.stringify(valueConfig.sourceValue);
        const value = `typedVariableValue${varSuffix}`;
        code += `${indent}const ${runtime} = chartEditStore?.__glrichRuntime || window?.__GLRICH_RUNTIME__ || null\n`;
        code += `${indent}if (typeof ${runtime}?.setTypedVariable !== 'function') throw new Error('当前预览不支持类型化变量赋值')\n`;
        const fromVariable = valueConfig.sourceType === 'variable';
        code += `${indent}const ${value} = ${fromVariable ? `${runtime}.getVariable(${source})` : `${eventVarName}?.[${source}]`}\n`;
        // 单选的历史事件用空字符串表示取消选择，数字和布尔变量用 null 表示清空。
        const normalizeClear = !fromVariable && (actionConfig.eventFieldType === 'number' || actionConfig.eventFieldType === 'boolean');
        code += `${indent}${runtime}.setTypedVariable(${JSON.stringify(targetVariableName)}, ${normalizeClear ? `${value} === '' ? null : ${value}` : value})\n`;
        return code;
    }

    if (targetType === 'sharedVariable' && targetVariableName) {
        const valueVarName = `sharedVariableValue${varSuffix}`;
        if (targetVariableMode === 'value') {
            code += ParameterValueCodeGenerator.generateValueAccessCode(valueConfig, {
                varName: valueVarName,
                indent,
                eventVarName,
                storeVarName: 'chartEditStore',
                indexSuffix: `${varSuffix}_shared`
            });
        } else if (targetVariableMode === 'show') {
            code += `${indent}let ${valueVarName} = true\n`;
        } else if (targetVariableMode === 'hide') {
            code += `${indent}let ${valueVarName} = false\n`;
        } else {
            code += `${indent}let ${valueVarName} = undefined\n`;
        }
        code += `${indent}try {\n`;
        code += `${indent}  const variableName${varSuffix} = ${JSON.stringify(targetVariableName)}\n`;
        code += `${indent}  const runtimeApi${varSuffix} = chartEditStore?.__glrichRuntime || window?.__GLRICH_RUNTIME__ || null\n`;
        code += `${indent}  const variableRuntime${varSuffix} = window?.__GLRICH_VARIABLE_RUNTIME__ || null\n`;
        code += `${indent}  let finalValue${varSuffix} = ${valueVarName}\n`;
        code += `${indent}  if (${JSON.stringify(targetVariableMode)} === 'toggle') {\n`;
        code += `${indent}    const currentValue${varSuffix} = variableRuntime${varSuffix}?.getValue ? variableRuntime${varSuffix}.getValue({ scope: 'page', name: variableName${varSuffix} }) : runtimeApi${varSuffix}?.getVariable?.(variableName${varSuffix})\n`;
        code += `${indent}    finalValue${varSuffix} = !Boolean(currentValue${varSuffix})\n`;
        code += `${indent}  }\n`;
        code += `${indent}  if (variableRuntime${varSuffix}?.setValue) {\n`;
        code += `${indent}    variableRuntime${varSuffix}.setValue({ scope: 'page', name: variableName${varSuffix} }, finalValue${varSuffix}, { origin: 'glrich-event' })\n`;
        code += `${indent}  } else if (runtimeApi${varSuffix}?.setVariable) {\n`;
        code += `${indent}    runtimeApi${varSuffix}.setVariable(variableName${varSuffix}, finalValue${varSuffix})\n`;
        code += `${indent}  }\n`;
        code += `${indent}} catch (e) {\n`;
        code += `${indent}  console.warn('[设置变量] 写入页面变量失败:', ${JSON.stringify(targetVariableName)}, e)\n`;
        code += `${indent}}\n`;
        return code;
    }

    if (targetType === 'w3dVariable' && targetVariableName) {
        targetComponents.forEach((compId: string, compIndex: number) => {
            const valueVarName = `targetValue${varSuffix}_${compIndex}`;
            if (targetVariableMode === 'value') {
                code += ParameterValueCodeGenerator.generateValueAccessCode(valueConfig, {
                    varName: valueVarName,
                    indent,
                    eventVarName,
                    storeVarName: 'chartEditStore',
                    indexSuffix: `${varSuffix}_${compIndex}`
                });
            } else if (targetVariableMode === 'show') {
                code += `${indent}let ${valueVarName} = true\n`;
            } else if (targetVariableMode === 'hide') {
                code += `${indent}let ${valueVarName} = false\n`;
            } else {
                code += `${indent}let ${valueVarName} = undefined\n`;
            }
            code += `${indent}try {\n`;
            code += `${indent}  const targetCompFound${varSuffix}_${compIndex} = chartEditStore.findComponentById('${compId}')\n`;
            code += `${indent}  const targetComp${varSuffix}_${compIndex} = targetCompFound${varSuffix}_${compIndex}?.component\n`;
            code += `${indent}  if (targetComp${varSuffix}_${compIndex}?.option) {\n`;
            code += `${indent}    const variableCommand${varSuffix}_${compIndex} = {\n`;
            code += `${indent}      name: ${JSON.stringify(targetVariableName)},\n`;
            code += `${indent}      value: ${valueVarName},\n`;
            code += `${indent}      operation: ${JSON.stringify(targetVariableMode)},\n`;
            code += `${indent}      requestId: 'w3d_var_${Date.now()}_${compIndex}',\n`;
            code += `${indent}      timestamp: Date.now()\n`;
            code += `${indent}    }\n`;
            code += `${indent}    const variableApi${varSuffix}_${compIndex} = (chartEditStore?.__glrichRuntime || window?.__GLRICH_RUNTIME__)?.getComponentApi?.(${JSON.stringify(compId)})\n`;
            code += `${indent}    if (variableApi${varSuffix}_${compIndex}?.executeVariableCommand) {\n`;
            code += `${indent}      await variableApi${varSuffix}_${compIndex}.executeVariableCommand(variableCommand${varSuffix}_${compIndex})\n`;
            code += `${indent}    } else {\n`;
            code += `${indent}      targetComp${varSuffix}_${compIndex}.option.__w3dVariableCommand = variableCommand${varSuffix}_${compIndex}\n`;
            code += `${indent}    }\n`;
            code += `${indent}  } else {\n`;
            code += `${indent}    console.warn('[设置值] 目标三维组件不存在或未初始化:', '${compId}')\n`;
            code += `${indent}  }\n`;
            code += `${indent}} catch (e) {\n`;
            code += `${indent}  console.warn('[设置值] 写入三维变量失败:', '${compId}', e)\n`;
            code += `${indent}}\n`;
        });
        return code;
    }

    targetComponents.forEach((compId: string, compIndex: number) => {
        // 使用代码生成器生成设置值的代码
        const setValueCode = ParameterValueCodeGenerator.generateSetComponentValueCode(compId, valueConfig, {
            indent,
            eventVarName,
            storeVarName: 'chartEditStore',
            indexSuffix: `${varSuffix}_${compIndex}`
        });
        code += setValueCode;
    });

    return code;
}
