/** 动作类型 */
export type ActionType =
    | 'display'
    | 'animation'
    | 'message'
    | 'navigation'
    | 'data'
    | 'setValue'
    | 'pageState'
    | 'remoteControl'
    | 'customCode'
    | 'componentEvent'
    | 'delay';

/** 动作定义接口 */
export interface ActionDefinition {
    /** 动作ID */
    id: string;
    /** 动作名称 */
    name: string;
    /** 动作类型 */
    type: ActionType;
    /** 历史图标元数据，由 UI 适配层解释 */
    icon?: unknown;
    /** 是否需要选择目标组件 */
    requiresComponents: boolean;
}

/** 可用动作列表 */
export const ACTION_OPTIONS: ActionDefinition[] = [
    { id: 'show', name: '显示', type: 'display', requiresComponents: true },
    { id: 'hide', name: '隐藏', type: 'display', requiresComponents: true },
    { id: 'toggle', name: '显隐切换', type: 'display', requiresComponents: true },
    { id: 'playAnimation', name: '播放动画', type: 'animation', requiresComponents: true },
    { id: 'showMessage', name: '消息提示', type: 'message', requiresComponents: false },
    { id: 'jumpToInternalPage', name: '跳转页面', type: 'navigation', requiresComponents: false },
    { id: 'setSubroute', name: '设置子路由', type: 'pageState', requiresComponents: false },
    { id: 'jumpToExternalUrl', name: '跳转URL', type: 'navigation', requiresComponents: false },
    { id: 'requestData', name: '刷新数据', type: 'data', requiresComponents: true },
    { id: 'setValue', name: '设置值', type: 'setValue', requiresComponents: true },
    { id: 'setVariable', name: '设置变量', type: 'setValue', requiresComponents: false },
    { id: 'setDisplayLayer', name: '设置显示Layer', type: 'pageState', requiresComponents: false },
    { id: 'triggerComponentEvent', name: '触发组件事件', type: 'componentEvent', requiresComponents: true },
    { id: 'delay', name: '延迟执行', type: 'delay', requiresComponents: false },
    { id: 'remoteControl', name: '远程控制', type: 'remoteControl', requiresComponents: false },
    { id: 'debugLog', name: '输出打印', type: 'customCode', requiresComponents: false },
    { id: 'customCode', name: '自定义代码', type: 'customCode', requiresComponents: false }
];

/** 获取动作的默认配置 */
export function getDefaultActionConfig(action: { type: string; id?: string }): Record<string, any> {
    if (action.id === 'setSubroute') return { pageUid: '', params: [] };
    if (action.type === 'customCode' && action.id === 'debugLog') {
        return {
            code: `async ({ event, data, meta, getEventValue }) => {
  console.log('三维点击事件', event)
  console.log('业务数据 event.data', data)
  console.log('辅助信息 event.meta', meta)
  console.log('业务ID', getEventValue('data.id'))
  console.log('业务名称', getEventValue('data.name'))
}`,
            async: false
        };
    }

    const configs: Record<string, Record<string, any>> = {
        display: {
            animation: { enabled: true, type: 'fadeIn', duration: 0.3 }
        },
        animation: {
            type: 'fadeIn', duration: 0.5, easing: 'ease-in-out', direction: 'normal',
            iterationCount: 1, delay: 0, properties: ['opacity', 'transform']
        },
        message: {
            message: '', type: 'info', duration: 3000
        },
        navigation: {
            linkType: action.id === 'jumpToInternalPage' ? 'internal' : 'external',
            pageId: '',
            externalUrl: '',
            openMode: 'self'
        },
        data: {
            showLoading: true,
            errorHandling: 'console'
        },
        setValue: {
            targetType: action.id === 'setVariable' ? 'sharedVariable' : 'componentValue',
            targetVariableName: '',
            targetVariableMode: 'value',
            sourceMode: 'upstreamOutput',
            sourceType: 'event',
            sourceValue: 'value'
        },
        pageState: {
            sourceType: 'static',
            sourceValue: '0',
            code: `async ({ getDisplayLayer, setDisplayLayer, getComponent, mouseEvent }) => {
  // 方式1：直接 return 一个 layer 数字，系统会自动设置
  const value = Number(mouseEvent?.value ?? 0)
  return Number.isFinite(value) ? value : 0

  // 方式2：也可以手动调用
  // const target = getComponent('组件ID')
  // const nextLayer = Number(target?.config?.option?.value ?? 0)
  // setDisplayLayer(nextLayer)
}`
        },
        componentEvent: {
            sceneComponentId: '',
            sceneComponentType: '',
            method: '',
            args: []
        },
        delay: {
            duration: 1
        },
        remoteControl: {
            controlType: 'business',
            targetProjectId: '',
            businessCommand: 'nextPage',
            commandParams: {},
            targetPageId: '',
            targetComponentId: '',
            componentAction: 'click'
        },
        customCode: {
            code: 'async ({ currentComponentId, currentComponent, getComponent }) => {\n  console.log("当前组件ID", currentComponentId)\n  console.log("当前组件信息", currentComponent) // { id, config, instance, api }\n\n  const target = getComponent("id_43m71841ak8000")\n  console.log("目标组件", target)\n  target?.api?.setVisibility?.(false)\n}',
            async: false
        }
    };
    return JSON.parse(JSON.stringify(configs[action.type] || {}));
}
