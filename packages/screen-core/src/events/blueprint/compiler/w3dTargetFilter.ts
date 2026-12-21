import type { W3DTargetFilterConfig } from '../types.js';

const W3D_TRIGGER_KEYS = new Set(['w3dClick', 'w3dDblClick', 'w3dHover', 'w3dHoverOut', 'w3dSelect', 'w3dSelectionChange']);

export function isW3DTrigger(trigger = '') {
    return W3D_TRIGGER_KEYS.has(String(trigger || ''));
}

export function hasActiveW3DTargetFilter(trigger = '', filter?: W3DTargetFilterConfig) {
    if (!isW3DTrigger(trigger)) return false;
    if (!filter?.enabled || !filter.mode || filter.mode === 'all') return false;
    if (filter.mode === 'component') return !!filter.componentIds?.length;
    if (filter.mode === 'componentType') return !!filter.componentTypes?.length;
    if (filter.mode === 'modelNode') {
        return !!filter.nodePaths?.length || !!filter.meshNames?.length || !!filter.objectUuids?.length;
    }
    if (filter.mode === 'businessData') return !!filter.businessRules?.length;
    return false;
}

export function generateW3DTargetFilterRuntimeCode() {
    return `const __matchW3DTarget = (event, filter) => {
  if (!filter || filter.enabled === false || !filter.mode || filter.mode === 'all') return true
  const data = event?.data || {}
  const meta = event?.meta || {}
  const toList = (value) => Array.isArray(value) ? value.map(item => String(item || '')).filter(Boolean) : []
  const has = (list, value) => !!value && list.includes(String(value))
  const getPath = (source, path) => String(path || '').split('.').filter(Boolean).reduce((acc, key) => acc?.[key], source)
  if (filter.mode === 'component') {
    const ids = toList(filter.componentIds)
    return has(ids, event?.componentId) || has(ids, event?.component?.id) || has(ids, data.componentId) || has(ids, data.id)
  }
  if (filter.mode === 'componentType') {
    const types = toList(filter.componentTypes)
    return has(types, event?.componentType) || has(types, event?.component?.type) || has(types, data.componentType) || has(types, data.type)
  }
  if (filter.mode === 'modelNode') {
    const nodePaths = toList(filter.nodePaths)
    const meshNames = toList(filter.meshNames)
    const objectUuids = toList(filter.objectUuids)
    return has(nodePaths, meta.nodePath || data.nodePath)
      || has(meshNames, meta.meshName || data.meshName)
      || has(objectUuids, meta.objectUuid || data.objectUuid)
  }
  if (filter.mode === 'businessData') {
    const rules = Array.isArray(filter.businessRules) ? filter.businessRules : []
    if (!rules.length) return true
    return rules.every((rule) => {
      const path = String(rule?.field || '').replace(/^event\\./, '')
      const current = /^(data|meta|target|component)\\./.test(path)
        ? getPath(event, path)
        : getPath(data, path)
      const expected = String(rule?.value ?? '')
      if (rule?.operator === 'neq') return String(current ?? '') !== expected
      if (rule?.operator === 'contains') return String(current ?? '').includes(expected)
      return String(current ?? '') === expected
    })
  }
  return true
}
`;
}

export function generateW3DTargetFilterCondition(filter: W3DTargetFilterConfig) {
    return `__matchW3DTarget(mouseEvent, ${JSON.stringify(filter)})`;
}
