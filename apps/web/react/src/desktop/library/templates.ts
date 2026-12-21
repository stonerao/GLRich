import type { Protocol } from './api';

type Template = [name: string, baseUrl: string, protocol?: Protocol];
export const templates: { title: string; items: Template[] }[] = [
    { title: '自定义与本机', items: [
        ['创建自定义供应商', ''], ['Ollama', 'http://127.0.0.1:11434/v1'], ['LM Studio', 'http://127.0.0.1:1234/v1'],
    ] },
    { title: '智谱', items: [
        ['BigModel API', 'https://open.bigmodel.cn/api/paas/v4/chat/completions'],
        ['Z.ai API', 'https://api.z.ai/api/paas/v4/chat/completions'],
        ['BigModel Coding Plan', 'https://open.bigmodel.cn/api/coding/paas/v4/chat/completions'],
        ['Z.ai Coding Plan', 'https://api.z.ai/api/coding/paas/v4/chat/completions'],
    ] },
    { title: '常用供应商', items: [
        ['DeepSeek', 'https://api.deepseek.com/v1'], ['Kimi', 'https://api.moonshot.cn/v1'],
        ['Kimi Code（国内）', 'https://api.kimi.com/coding', 'anthropic'], ['Kimi Code（国际）', 'https://api.kimi.com/coding', 'anthropic'],
        ['MiniMax', 'https://api.minimax.io/v1'], ['MiniMax M Plan（中国）', 'https://api.minimaxi.com/anthropic', 'anthropic'],
        ['阿里云百炼（中国）', 'https://dashscope.aliyuncs.com/compatible-mode/v1'], ['阿里云百炼（国际）', 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1'],
        ['阿里云百炼 Coding Plan', 'https://coding.dashscope.aliyuncs.com/v1'], ['阿里云百炼 Token Plan 团队版', ''],
        ['火山方舟 API', 'https://ark.cn-beijing.volces.com/api/v3/chat/completions'], ['火山方舟 Coding Plan', 'https://ark.cn-beijing.volces.com/api/coding/v3/chat/completions'],
        ['火山方舟 Agent Plan', ''], ['腾讯 TokenHub 广州', ''], ['腾讯 TokenHub 新加坡', ''],
        ['Xiaomi MiMo API', 'https://api.xiaomimimo.com/v1'], ['Xiaomi MiMo Token Plan', ''],
        ['阶跃星辰 API', 'https://api.stepfun.com/v1'], ['阶跃星辰 Step Plan', ''],
    ] },
    { title: '国际与兼容接口', items: [
        ['OpenAI', 'https://api.openai.com/v1'], ['Anthropic', 'https://api.anthropic.com', 'anthropic'],
        ['Gemini 兼容接口', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'],
    ] },
];
export function requestUrl(base: string, protocol: Protocol) {
    const root = base.trim().replace(/\/+$/, ''), path = protocol === 'openai' ? '/chat/completions' : '/messages';
    if (!root || root.endsWith(path)) return root;
    return root + (root.endsWith('/v1') ? '' : '/v1') + path;
}
