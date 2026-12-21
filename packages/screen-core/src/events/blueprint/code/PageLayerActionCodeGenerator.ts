import type { CodeGeneratorContext, PageLayerActionConfig } from './types.js';
import { ParameterValueCodeGenerator } from '../parameters/generator.js';

export function generatePageLayerActionCode(
    actionConfig: PageLayerActionConfig,
    context: CodeGeneratorContext
): string {
    const { indent, varSuffix, eventIndex } = context;
    const rawValueVar = `displayLayerRaw${varSuffix}`;
    const layerValueVar = `displayLayerValue${varSuffix}`;
    const customCode = actionConfig.code || '';

    let result = `${indent}// 设置页面显示 Layer\n`;
    if (actionConfig.sourceType === 'customCode') {
        const customFnVar = `pageLayerCustomFn${varSuffix}`;
        const customResultVar = `pageLayerCustomResult${varSuffix}`;
        const runtimeApiVar = `pageLayerRuntimeApi${varSuffix}`;
        const currentComponentIdVar = `pageLayerCurrentComponentId${varSuffix}`;
        const componentsMapVar = `pageLayerComponentsMap${varSuffix}`;

        if (!customCode.trim()) {
            result += `${indent}// 自定义代码为空，回退为 Layer 0\n`;
            result += `${indent}if (window.__GLRICH_RUNTIME__?.setDisplayLayer) {\n`;
            result += `${indent}  window.__GLRICH_RUNTIME__.setDisplayLayer(0)\n`;
            result += `${indent}} else if (chartEditStore?.setEditCanvasConfig) {\n`;
            result += `${indent}  chartEditStore.setEditCanvasConfig('displayLayer', 0)\n`;
            result += `${indent}}\n`;
            return result;
        }

        result += `${indent}try {\n`;
        result += `${indent}  const ${componentsMapVar} = components || {}\n`;
        result += `${indent}  const ${runtimeApiVar} = chartEditStore?.__glrichRuntime || window?.__GLRICH_RUNTIME__ || null\n`;
        result += `${indent}  const ${currentComponentIdVar} = sourceComponentId || mouseEvent?.componentId || mouseEvent?.target?.id || ''\n`;
        result += `${indent}  const getComponent${varSuffix} = (id) => {\n`;
        result += `${indent}    if (!id) return null\n`;
        result += `${indent}    return {\n`;
        result += `${indent}      id,\n`;
        result += `${indent}      config: ${runtimeApiVar}?.getComponentConfig ? ${runtimeApiVar}.getComponentConfig(id) : chartEditStore?.findComponentById?.(id)?.component || null,\n`;
        result += `${indent}      instance: ${runtimeApiVar}?.getComponentInstance ? ${runtimeApiVar}.getComponentInstance(id) : ${componentsMapVar}[id] || null,\n`;
        result += `${indent}      api: ${runtimeApiVar}?.getComponentApi ? ${runtimeApiVar}.getComponentApi(id) : null\n`;
        result += `${indent}    }\n`;
        result += `${indent}  }\n`;
        result += `${indent}  const getDisplayLayer${varSuffix} = () => {\n`;
        result += `${indent}    return ${runtimeApiVar}?.getDisplayLayer ? ${runtimeApiVar}.getDisplayLayer() : chartEditStore?.getEditCanvasConfig?.displayLayer ?? 0\n`;
        result += `${indent}  }\n`;
        result += `${indent}  const setDisplayLayer${varSuffix} = (layer) => {\n`;
        result += `${indent}    const parsed = Number(layer)\n`;
        result += `${indent}    const normalized = Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0\n`;
        result += `${indent}    if (${runtimeApiVar}?.setDisplayLayer) {\n`;
        result += `${indent}      ${runtimeApiVar}.setDisplayLayer(normalized)\n`;
        result += `${indent}    } else if (chartEditStore?.setEditCanvasConfig) {\n`;
        result += `${indent}      chartEditStore.setEditCanvasConfig('displayLayer', normalized)\n`;
        result += `${indent}    }\n`;
        result += `${indent}    return normalized\n`;
        result += `${indent}  }\n`;
        result += `${indent}  const ${customFnVar} = new Function('return (' + ${JSON.stringify(customCode)} + ')')()\n`;
        result += `${indent}  if (typeof ${customFnVar} !== 'function') {\n`;
        result += `${indent}    throw new Error('设置显示Layer的自定义代码必须为 function')\n`;
        result += `${indent}  }\n`;
        result += `${indent}  const ${customResultVar} = await Promise.resolve(${customFnVar}({\n`;
        result += `${indent}    mouseEvent,\n`;
        result += `${indent}    sourceComponentId,\n`;
        result += `${indent}    currentComponentId: ${currentComponentIdVar},\n`;
        result += `${indent}    currentComponent: ${currentComponentIdVar} ? getComponent${varSuffix}(${currentComponentIdVar}) : null,\n`;
        result += `${indent}    getComponent: getComponent${varSuffix},\n`;
        result += `${indent}    chartEditStore,\n`;
        result += `${indent}    runtimeApi: ${runtimeApiVar},\n`;
        result += `${indent}    getDisplayLayer: getDisplayLayer${varSuffix},\n`;
        result += `${indent}    setDisplayLayer: setDisplayLayer${varSuffix}\n`;
        result += `${indent}  }))\n`;
        result += `${indent}  if (${customResultVar} !== undefined) {\n`;
        result += `${indent}    setDisplayLayer${varSuffix}(${customResultVar})\n`;
        result += `${indent}  }\n`;
        result += `${indent}} catch (e${varSuffix}) {\n`;
        result += `${indent}  console.error('[事件${eventIndex + 1}] 设置显示Layer自定义代码执行错误:', e${varSuffix})\n`;
        result += `${indent}}\n`;
        return result;
    }

    result = `${indent}// 设置页面显示 Layer\n`;
    result += ParameterValueCodeGenerator.generateValueAccessCode(
        {
            sourceType: actionConfig.sourceType || 'static',
            sourceValue: actionConfig.sourceValue || '0'
        },
        {
            varName: rawValueVar,
            indent,
            eventVarName: 'mouseEvent',
            storeVarName: 'chartEditStore',
            indexSuffix: `_${eventIndex}`
        }
    );
    result += `${indent}const ${layerValueVar}Num = Number(${rawValueVar})\n`;
    result += `${indent}const ${layerValueVar} = Number.isFinite(${layerValueVar}Num) ? Math.max(0, Math.floor(${layerValueVar}Num)) : 0\n`;
    result += `${indent}if (window.__GLRICH_RUNTIME__?.setDisplayLayer) {\n`;
    result += `${indent}  window.__GLRICH_RUNTIME__.setDisplayLayer(${layerValueVar})\n`;
    result += `${indent}} else if (chartEditStore?.setEditCanvasConfig) {\n`;
    result += `${indent}  chartEditStore.setEditCanvasConfig('displayLayer', ${layerValueVar})\n`;
    result += `${indent}}\n`;
    return result;
}
