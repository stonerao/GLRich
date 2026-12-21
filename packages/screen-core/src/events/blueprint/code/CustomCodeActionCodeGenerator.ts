/**
 * 自定义代码动作代码生成器
 */

import type { CodeGeneratorContext, CustomCodeActionConfig } from './types.js';

/**
 * 生成自定义代码执行的代码
 */
export function generateCustomCodeActionCode(
    actionConfig: CustomCodeActionConfig,
    context: CodeGeneratorContext
): string {
    const { indent, varSuffix, eventIndex } = context;
    const eventVarName = context.eventVarName || 'mouseEvent';
    const code = actionConfig.code || '';

    if (!code.trim()) {
        return `${indent}// [事件${eventIndex + 1}] 自定义代码为空\n`;
    }

    let result = '';
    result += `${indent}// 执行自定义代码\n`;
    result += `${indent}try {\n`;
    result += `${indent}  const componentsMap${varSuffix} = components || {};\n`;
    result += `${indent}  const eventRegistry${varSuffix} = window?.eventRegistry || null;\n`;
    result += `${indent}  const runtimeApi${varSuffix} = chartEditStore?.__glrichRuntime || window?.__GLRICH_RUNTIME__ || null;\n`;
    result += `${indent}  const eventData${varSuffix} = ${eventVarName} || {};\n`;
    result += `${indent}  const data${varSuffix} = eventData${varSuffix}?.data || {};\n`;
    result += `${indent}  const meta${varSuffix} = eventData${varSuffix}?.meta || {};\n`;
    result += `${indent}  const getEventValue${varSuffix} = (path, fallbackValue = undefined) => {\n`;
    result += `${indent}    if (!path) return eventData${varSuffix};\n`;
    result += `${indent}    try {\n`;
    result += `${indent}      const value = String(path).split('.').filter(Boolean).reduce((acc, key) => acc?.[key], eventData${varSuffix});\n`;
    result += `${indent}      return value === undefined ? fallbackValue : value;\n`;
    result += `${indent}    } catch {\n`;
    result += `${indent}      return fallbackValue;\n`;
    result += `${indent}    }\n`;
    result += `${indent}  };\n`;
    result += `${indent}  const currentComponentId${varSuffix} = sourceComponentId || ${eventVarName}?.componentId || ${eventVarName}?.target?.id || '';\n`;
    result += `${indent}  const getComponentConfigById${varSuffix} = (id) => {\n`;
    result += `${indent}    if (!id) return null;\n`;
    result += `${indent}    if (runtimeApi${varSuffix}?.getComponentConfig) return runtimeApi${varSuffix}.getComponentConfig(id);\n`;
    result += `${indent}    return chartEditStore?.findComponentById?.(id)?.component || null;\n`;
    result += `${indent}  };\n`;
    result += `${indent}  const getComponentRuntimeById${varSuffix} = (id) => {\n`;
    result += `${indent}    if (!id) return null;\n`;
    result += `${indent}    if (runtimeApi${varSuffix}?.getComponentInstance) return runtimeApi${varSuffix}.getComponentInstance(id);\n`;
    result += `${indent}    return componentsMap${varSuffix}[id] || null;\n`;
    result += `${indent}  };\n`;
    result += `${indent}  const getComponentApiById${varSuffix} = (id) => {\n`;
    result += `${indent}    if (!id) return null;\n`;
    result += `${indent}    return runtimeApi${varSuffix}?.getComponentApi ? runtimeApi${varSuffix}.getComponentApi(id) : null;\n`;
    result += `${indent}  };\n`;
    result += `${indent}  const getComponent${varSuffix} = (id) => {\n`;
    result += `${indent}    if (!id) return null;\n`;
    result += `${indent}    const componentRef = {\n`;
    result += `${indent}      id,\n`;
    result += `${indent}      config: getComponentConfigById${varSuffix}(id),\n`;
    result += `${indent}      instance: getComponentRuntimeById${varSuffix}(id),\n`;
    result += `${indent}      api: getComponentApiById${varSuffix}(id)\n`;
    result += `${indent}    };\n`;
    result += `${indent}    if (!componentRef.config && !componentRef.instance && !componentRef.api) {\n`;
    result += `${indent}      console.warn('[事件${eventIndex + 1}] getComponent 未找到组件:', id, { currentComponentId: currentComponentId${varSuffix} });\n`;
    result += `${indent}      return null;\n`;
    result += `${indent}    }\n`;
    result += `${indent}    return componentRef;\n`;
    result += `${indent}  };\n`;
    result += `${indent}  const currentComponent${varSuffix} = currentComponentId${varSuffix} ? getComponent${varSuffix}(currentComponentId${varSuffix}) : null;\n`;
    result += `${indent}  const currentComponentConfig${varSuffix} = currentComponent${varSuffix}?.config || null;\n`;
    result += `${indent}  const executeW3DCommand${varSuffix} = async (w3dComponentId, command) => {\n`;
    result += `${indent}    if (!w3dComponentId || !command || typeof command !== 'object') {\n`;
    result += `${indent}      return { success: false, reason: 'invalid_command' };\n`;
    result += `${indent}    }\n`;
    result += `${indent}    const requestId = command.requestId || ('w3d_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));\n`;
    result += `${indent}    const target = getComponent${varSuffix}(w3dComponentId);\n`;
    result += `${indent}    if (!target) {\n`;
    result += `${indent}      return { success: false, reason: 'w3d_component_not_found', componentId: w3dComponentId, requestId };\n`;
    result += `${indent}    }\n`;
    result += `${indent}    const normalizedCommand = {\n`;
    result += `${indent}      componentId: command.componentId || '',\n`;
    result += `${indent}      componentType: command.componentType || '',\n`;
    result += `${indent}      method: command.method || command.action || '',\n`;
    result += `${indent}      args: Array.isArray(command.args) ? command.args : [],\n`;
    result += `${indent}      requestId\n`;
    result += `${indent}    };\n`;
    result += `${indent}    if (!normalizedCommand.method) {\n`;
    result += `${indent}      return { success: false, reason: 'invalid_command_method', requestId };\n`;
    result += `${indent}    }\n`;
    result += `${indent}    const runtimeInstance = target.instance;\n`;
    result += `${indent}    const directExecutor =\n`;
    result += `${indent}      runtimeInstance?.executeW3DCommand ||\n`;
    result += `${indent}      runtimeInstance?.executeComponentCommand ||\n`;
    result += `${indent}      runtimeInstance?.exposed?.executeW3DCommand ||\n`;
    result += `${indent}      runtimeInstance?.exposed?.executeComponentCommand ||\n`;
    result += `${indent}      runtimeInstance?.proxy?.executeW3DCommand ||\n`;
    result += `${indent}      runtimeInstance?.proxy?.executeComponentCommand ||\n`;
    result += `${indent}      runtimeInstance?.$?.exposed?.executeW3DCommand ||\n`;
    result += `${indent}      runtimeInstance?.$?.exposed?.executeComponentCommand ||\n`;
    result += `${indent}      runtimeInstance?.$?.proxy?.executeW3DCommand ||\n`;
    result += `${indent}      runtimeInstance?.$?.proxy?.executeComponentCommand;\n`;
    result += `${indent}    if (typeof directExecutor === 'function') {\n`;
    result += `${indent}      const maxRetries = 20;\n`;
    result += `${indent}      const retryDelay = 100;\n`;
    result += `${indent}      let lastResult = null;\n`;
    result += `${indent}      for (let i = 0; i <= maxRetries; i++) {\n`;
    result += `${indent}        const directResult = await Promise.resolve(directExecutor(normalizedCommand));\n`;
    result += `${indent}        lastResult = directResult;\n`;
    result += `${indent}        if (directResult?.reason !== 'scene_not_initialized') {\n`;
    result += `${indent}          return { ...directResult, requestId: requestId || directResult?.requestId || '' };\n`;
    result += `${indent}        }\n`;
    result += `${indent}        if (i < maxRetries) {\n`;
    result += `${indent}          await new Promise(resolve => setTimeout(resolve, retryDelay));\n`;
    result += `${indent}        }\n`;
    result += `${indent}      }\n`;
    result += `${indent}      return {\n`;
    result += `${indent}        ...(lastResult || { success: false, reason: 'scene_not_initialized' }),\n`;
    result += `${indent}        requestId: requestId || lastResult?.requestId || '',\n`;
    result += `${indent}        retries: maxRetries + 1\n`;
    result += `${indent}      };\n`;
    result += `${indent}    }\n`;
    result += `${indent}    return {\n`;
    result += `${indent}      success: false,\n`;
    result += `${indent}      reason: 'w3d_method1_not_available',\n`;
    result += `${indent}      componentId: w3dComponentId,\n`;
    result += `${indent}      requestId,\n`;
    result += `${indent}      instanceShape: {\n`;
    result += `${indent}        hasInstance: !!runtimeInstance,\n`;
    result += `${indent}        hasExposed: !!runtimeInstance?.exposed,\n`;
    result += `${indent}        hasProxy: !!runtimeInstance?.proxy,\n`;
    result += `${indent}        hasDollarExposed: !!runtimeInstance?.$?.exposed,\n`;
    result += `${indent}        hasDollarProxy: !!runtimeInstance?.$?.proxy\n`;
    result += `${indent}      },\n`;
    result += `${indent}      hint: '请确保 W3DEditor 实例暴露 executeW3DCommand（方法1：ref 直接调用）'\n`;
    result += `${indent}    };\n`;
    result += `${indent}  };\n`;

    // ==================== listW3DComponents ====================
    result += `${indent}  const listW3DComponents${varSuffix} = (w3dComponentId) => {\n`;
    result += `${indent}    if (!w3dComponentId) {\n`;
    result += `${indent}      return { success: false, reason: 'invalid_w3d_component_id', components: [] };\n`;
    result += `${indent}    }\n`;
    result += `${indent}    const target = getComponent${varSuffix}(w3dComponentId);\n`;
    result += `${indent}    if (!target) {\n`;
    result += `${indent}      return { success: false, reason: 'w3d_component_not_found', componentId: w3dComponentId, components: [] };\n`;
    result += `${indent}    }\n`;
    result += `${indent}    const inst = target.instance;\n`;
    result += `${indent}    const listFn =\n`;
    result += `${indent}      inst?.listSceneComponents ||\n`;
    result += `${indent}      inst?.exposed?.listSceneComponents ||\n`;
    result += `${indent}      inst?.proxy?.listSceneComponents ||\n`;
    result += `${indent}      inst?.$?.exposed?.listSceneComponents ||\n`;
    result += `${indent}      inst?.$?.proxy?.listSceneComponents;\n`;
    result += `${indent}    if (typeof listFn === 'function') {\n`;
    result += `${indent}      return listFn();\n`;
    result += `${indent}    }\n`;
    result += `${indent}    return { success: false, reason: 'listSceneComponents_not_available', components: [] };\n`;
    result += `${indent}  };\n`;

    // ==================== getW3DSceneInfo ====================
    result += `${indent}  const getW3DSceneInfo${varSuffix} = (w3dComponentId) => {\n`;
    result += `${indent}    const list = listW3DComponents${varSuffix}(w3dComponentId);\n`;
    result += `${indent}    if (!list.success) return list;\n`;
    result += `${indent}    return {\n`;
    result += `${indent}      success: true,\n`;
    result += `${indent}      totalComponents: list.components.length,\n`;
    result += `${indent}      components: list.components.map(c => ({\n`;
    result += `${indent}        name: c.name,\n`;
    result += `${indent}        type: c.type || c.className,\n`;
    result += `${indent}        methods: c.methods,\n`;
    result += `${indent}        isMounted: c.isMounted\n`;
    result += `${indent}      }))\n`;
    result += `${indent}    };\n`;
    result += `${indent}  };\n`;

    result += `${indent}  const callbackArgs${varSuffix} = {\n`;
    result += `${indent}    event: eventData${varSuffix},\n`;
    result += `${indent}    mouseEvent: eventData${varSuffix},\n`;
    result += `${indent}    data: data${varSuffix},\n`;
    result += `${indent}    meta: meta${varSuffix},\n`;
    result += `${indent}    getEventValue: getEventValue${varSuffix},\n`;
    result += `${indent}    chartEditStore,\n`;
    result += `${indent}    sourceComponentId,\n`;
    result += `${indent}    node_modules: typeof node_modules === 'undefined' ? {} : node_modules,\n`;
    result += `${indent}    eventRegistry: eventRegistry${varSuffix},\n`;
    result += `${indent}    runtimeApi: runtimeApi${varSuffix},\n`;
    result += `${indent}    componentsMap: componentsMap${varSuffix},\n`;
    result += `${indent}    currentComponentId: currentComponentId${varSuffix},\n`;
    result += `${indent}    currentComponentConfig: currentComponentConfig${varSuffix},\n`;
    result += `${indent}    currentComponent: currentComponent${varSuffix},\n`;
    result += `${indent}    getComponent: getComponent${varSuffix},\n`;
    result += `${indent}    executeW3DCommand: executeW3DCommand${varSuffix},\n`;
    result += `${indent}    listW3DComponents: listW3DComponents${varSuffix},\n`;
    result += `${indent}    getW3DSceneInfo: getW3DSceneInfo${varSuffix},\n`;
    result += `${indent}    getComponentById: getComponentConfigById${varSuffix},\n`;
    result += `${indent}    getComponentConfigById: getComponentConfigById${varSuffix},\n`;
    result += `${indent}    getComponentRuntimeById: getComponentRuntimeById${varSuffix},\n`;
    result += `${indent}    getComponentApiById: getComponentApiById${varSuffix}\n`;
    result += `${indent}  };\n`;
    result += `${indent}  const userCode${varSuffix} = ${JSON.stringify(code)};\n`;
    result += `${indent}  const userFn${varSuffix} = new Function('return (' + userCode${varSuffix} + ')')();\n`;
    result += `${indent}  if (typeof userFn${varSuffix} !== 'function') {\n`;
    result += `${indent}    throw new Error('自定义代码必须为 function，示例：async ({ mouseEvent }) => { ... }');\n`;
    result += `${indent}  }\n`;
    result += `${indent}  await Promise.resolve(userFn${varSuffix}(callbackArgs${varSuffix}));\n`;

    result += `${indent}} catch (e${varSuffix}) {\n`;
    result += `${indent}  console.error('[事件${eventIndex + 1}] 自定义代码执行错误:', e${varSuffix}, {\n`;
    result += `${indent}    sourceComponentId,\n`;
    result += `${indent}    currentComponentId: sourceComponentId || ${eventVarName}?.componentId || ${eventVarName}?.target?.id || '',\n`;
    result += `${indent}    mouseEvent: ${eventVarName} || {}\n`;
    result += `${indent}  })\n`;
    result += `${indent}}\n`;

    return result;
}
