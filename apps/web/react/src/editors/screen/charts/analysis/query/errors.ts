export function queryError(error: unknown): string {
    const response = (error as { response?: { data?: unknown } } | null)?.response?.data;
    for (const value of [response, error]) if (value && typeof value === 'object' && 'message' in value) {
        if (typeof value.message === 'string' && value.message) return value.message;
        if (Array.isArray(value.message) && value.message.length && value.message.every(item => typeof item === 'string')) return value.message.join('；');
    }
    return typeof error === 'string' && error ? error : '分析查询失败，请检查来源和字段配置';
}
