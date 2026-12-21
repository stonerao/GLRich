/**
 * @typedef {Object} ComponentAdditionState
 * @property {boolean} registered
 * @property {boolean} exposedInLibrary
 * @property {boolean} enabled
 * @property {boolean} hidden
 * @property {boolean} disabled
 * @property {boolean} unique
 */

/**
 * 仅判定普通添加权限；模型输出不能绕过隐藏、禁用或唯一性限制。
 * @param {ComponentAdditionState} state
 * @param {boolean} [hasExistingInstance]
 * @returns {{canAdd: boolean, reason: 'unregistered' | 'hidden' | 'disabled' | 'not_exposed' | 'unique' | null}}
 */
export function evaluateComponentAddition(state, hasExistingInstance = false) {
    if (!state.registered) return { canAdd: false, reason: 'unregistered' };
    if (state.hidden) return { canAdd: false, reason: 'hidden' };
    if (!state.enabled || state.disabled) return { canAdd: false, reason: 'disabled' };
    if (!state.exposedInLibrary) return { canAdd: false, reason: 'not_exposed' };
    if (state.unique && hasExistingInstance) return { canAdd: false, reason: 'unique' };
    return { canAdd: true, reason: null };
}
