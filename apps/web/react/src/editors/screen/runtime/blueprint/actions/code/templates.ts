import type { CodeTemplate } from '../../CodeTemplates';

const documented = (code: string) => '/** @param {GlRichBlueprint.EventContext} context */\n' + code;

export function customCodeTemplates(targetId: string, sceneId: string): CodeTemplate[] {
    const target = JSON.stringify(targetId), scene = JSON.stringify(sceneId);
    return [
        { id: 'w3dLog', label: '打印三维点击数据', code: `async ({ event, data, meta, getEventValue }) => {
  console.log('三维点击事件', event)
  console.log('业务数据', data, meta)
  console.log('业务ID', getEventValue('data.id'))
  console.log('业务名称', getEventValue('data.name'))
}` },
        { id: 'w3dToComponent', label: '三维数据写入组件', disabled: !targetId, code: `async ({ data, getComponent }) => {
  const target = getComponent(${target})
  target?.api?.setCurrentValue?.(data?.name ?? data?.id ?? '')
}` },
        { id: 'current', label: '当前组件信息', code: `async ({ currentComponentId, currentComponent }) => {
  console.log('当前组件ID', currentComponentId)
  console.log('当前组件', currentComponent)
}` },
        { id: 'other', label: '读取其他组件', disabled: !targetId, code: `async ({ getComponent }) => {
  console.log('目标组件', getComponent(${target}))
}` },
        { id: 'visibility', label: '控制组件显隐', disabled: !targetId, code: `async ({ getComponent }) => {
  getComponent(${target})?.api?.setVisibility?.(false)
}` },
        { id: 'w3dStart', label: '触发三维组件方法', disabled: !sceneId, code: `async ({ executeW3DCommand, getW3DSceneInfo }) => {
  console.log('三维组件列表', getW3DSceneInfo(${scene}))
  // 根据组件列表填写场景内组件标识和方法名。
  const result = await executeW3DCommand(${scene}, {
    componentId: '场景内组件标识',
    method: 'start',
    args: []
  })
  if (!result?.success) console.warn('三维命令失败', result)
}` },
        { id: 'w3dList', label: '查看三维组件列表', disabled: !sceneId, code: `async ({ listW3DComponents, getW3DSceneInfo }) => {
  console.log('三维组件', listW3DComponents(${scene}))
  console.log('三维组件方法', getW3DSceneInfo(${scene}))
}` },
        { id: 'basic', label: '基础模板', code: `async ({ mouseEvent }) => {
  console.log('事件触发', mouseEvent)
}` },
        { id: 'api', label: 'API调用', code: `async ({ currentComponentId }) => {
  try {
    const response = await fetch('/api/data')
    const data = await response.json()
    console.log('API响应', currentComponentId, data)
  } catch (error) {
    console.error('API调用失败', error)
  }
}` },
        { id: 'component', label: '组件操作', disabled: !targetId, code: `async ({ data, getComponent }) => {
  getComponent(${target})?.api?.setCurrentValue?.(data?.value ?? data?.name ?? 0)
}` }
    ].map(template => ({ ...template, code: documented(template.code) }));
}
