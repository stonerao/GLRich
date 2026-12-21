/**
 * 三维组件事件动作代码生成器
 */

import type { CodeGeneratorContext, ComponentEventActionConfig } from './types.js';
import { escapeQuotes } from './utils.js';

export function generateComponentEventActionCode(
    targetComponents: string[],
    actionConfig: ComponentEventActionConfig,
    context: CodeGeneratorContext
): string {
    const { indent, varSuffix, eventIndex } = context;
    const w3dComponentId = targetComponents[0] || '';
    const sceneComponentId = escapeQuotes(actionConfig.sceneComponentId || '');
    const sceneComponentType = escapeQuotes(actionConfig.sceneComponentType || '');
    const resolvedSceneComponentType = sceneComponentId ? '' : sceneComponentType;
    const method = escapeQuotes(actionConfig.method || '');
    const rawArgs = Array.isArray(actionConfig.args) ? actionConfig.args : [];
    const args = JSON.stringify(rawArgs);

    if (!w3dComponentId || !method) {
        return `${indent}// [事件${eventIndex + 1}] 三维组件事件配置不完整\n`;
    }

    let code = `${indent}// 触发三维组件事件\n`;
    code += `${indent}try {\n`;
    code += `${indent}  const runtimeApi${varSuffix} = chartEditStore?.__glrichRuntime || window?.__GLRICH_RUNTIME__ || null\n`;
    code += `${indent}  const componentsMap${varSuffix} = components || {}\n`;
    code += `${indent}  const runtimeInstance${varSuffix} = runtimeApi${varSuffix}?.getComponentInstance?.('${escapeQuotes(w3dComponentId)}') || componentsMap${varSuffix}['${escapeQuotes(w3dComponentId)}'] || null\n`;
    code += `${indent}  const executeFn${varSuffix} =\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.executeW3DCommand ||\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.executeComponentCommand ||\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.exposed?.executeW3DCommand ||\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.exposed?.executeComponentCommand ||\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.proxy?.executeW3DCommand ||\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.proxy?.executeComponentCommand ||\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.$?.exposed?.executeW3DCommand ||\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.$?.exposed?.executeComponentCommand ||\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.$?.proxy?.executeW3DCommand ||\n`;
    code += `${indent}    runtimeInstance${varSuffix}?.$?.proxy?.executeComponentCommand\n`;
    code += `${indent}  if (typeof executeFn${varSuffix} !== 'function') {\n`;
    code += `${indent}    console.warn('[事件${eventIndex + 1}] W3DEditor 未暴露 executeW3DCommand', { componentId: '${escapeQuotes(w3dComponentId)}' })\n`;
    code += `${indent}  } else {\n`;
    code += `${indent}    const maxRetries${varSuffix} = 20\n`;
    code += `${indent}    const retryDelay${varSuffix} = 100\n`;
    code += `${indent}    let result${varSuffix} = null\n`;
    code += `${indent}    for (let i${varSuffix} = 0; i${varSuffix} <= maxRetries${varSuffix}; i${varSuffix}++) {\n`;
    code += `${indent}      result${varSuffix} = await Promise.resolve(executeFn${varSuffix}({\n`;
    code += `${indent}        componentId: '${sceneComponentId}',\n`;
    code += `${indent}        componentType: '${resolvedSceneComponentType}',\n`;
    code += `${indent}        method: '${method}',\n`;
    code += `${indent}        args: ${args}\n`;
    code += `${indent}      }))\n`;
    code += `${indent}      if (result${varSuffix}?.reason === 'component_or_method_not_found' && '${sceneComponentId}' && '${sceneComponentType}') {\n`;
    code += `${indent}        result${varSuffix} = await Promise.resolve(executeFn${varSuffix}({\n`;
    code += `${indent}          componentId: '${sceneComponentId}',\n`;
    code += `${indent}          componentType: '',\n`;
    code += `${indent}          method: '${method}',\n`;
    code += `${indent}          args: ${args}\n`;
    code += `${indent}        }))\n`;
    code += `${indent}      }\n`;
    code += `${indent}      if (result${varSuffix}?.reason !== 'scene_not_initialized') break\n`;
    code += `${indent}      if (i${varSuffix} < maxRetries${varSuffix}) {\n`;
    code += `${indent}        await new Promise(resolve => setTimeout(resolve, retryDelay${varSuffix}))\n`;
    code += `${indent}      }\n`;
    code += `${indent}    }\n`;
    code += `${indent}    if (!result${varSuffix}?.success) {\n`;
    code += `${indent}      console.warn('[事件${eventIndex + 1}] 三维组件事件触发失败', result${varSuffix})\n`;
    code += `${indent}    }\n`;
    code += `${indent}  }\n`;
    code += `${indent}} catch (e${varSuffix}) {\n`;
    code += `${indent}  console.error('[事件${eventIndex + 1}] 三维组件事件执行错误:', e${varSuffix})\n`;
    code += `${indent}}\n`;

    return code;
}
