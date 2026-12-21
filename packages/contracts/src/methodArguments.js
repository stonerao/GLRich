/**
 * @typedef {{name: string, type: string, required?: boolean}} MethodParameter
 */

/**
 * 校验已声明的参数槽位；未完整描述的方法暂不据参数表长度拒绝扩展参数。
 * UI defaultValue 不代表执行授权，也不替代组件自身的默认参数。
 * @param {{params?: MethodParameter[]}} method
 * @param {unknown} args
 * @returns {{success: boolean, message?: string}}
 */
export function validateComponentMethodArguments(method, args) {
    if (!Array.isArray(args)) return { success: false, message: '组件方法 args 必须为数组' };
    const parameters = method.params || [];
    for (let index = 0; index < parameters.length; index++) {
        const parameter = parameters[index];
        const value = args[index];
        if (value === undefined) {
            if (parameter.required) {
                return { success: false, message: `缺少必填参数: ${parameter.name}` };
            }
            continue;
        }
        let valid;
        switch (parameter.type) {
            case 'string': valid = typeof value === 'string'; break;
            case 'boolean': valid = typeof value === 'boolean'; break;
            case 'number': valid = typeof value === 'number' && Number.isFinite(value); break;
            case 'array': valid = Array.isArray(value); break;
            case 'object': valid = value !== null && typeof value === 'object' && !Array.isArray(value); break;
            default:
                return { success: false, message: `参数 ${parameter.name} 的类型声明不受支持: ${parameter.type}` };
        }
        if (!valid) {
            return { success: false, message: `参数 ${parameter.name} 必须为 ${parameter.type}` };
        }
    }
    return { success: true };
}
