import { desktopAgentAvailable } from '../../../desktop/tabs';

export const fontManagementPath = '/glrich/font-management';
export const resourceManagementPath = '/glrich/resource-management';
const templateMarketPath = '/glrich/template-market';
export const templateMarketTool = 'project.template_market';
const paths: Record<string, string> = {
    项目: '/glrich/items',
    项目中枢: '/glrich/items',
    社区中心: '/glrich/community-center',
    发布管理: '/glrich/shares',
    数据集: '/glrich/datamanagement',
    模板市场: templateMarketPath,
    模板库: templateMarketPath,
    数据模型: '/glrich/datamanagement',
    数据接入: '/glrich/dataaccess',
    字体管理: fontManagementPath,
    资源管理: resourceManagementPath,
    平台管理: '/glrich/organization',
    自定义组件: '/glrich/custom-component',
    AI管理: '/glrich/ai-management',
    'AI 管理': '/glrich/ai-management',
    使用日志: '/glrich/operation-log',
    操作日志: '/glrich/operation-log',
    Bug管理: '/glrich/bug-management',
    'Bug 管理': '/glrich/bug-management'
};

export function workspacePagePath(target: string) {
    const name = target.trim();
    if (desktopAgentAvailable()) {
        const desktop: Record<string, string> = { 插件扩展: 'extensions', 技能库: 'skills', 模型供应商: 'providers', 工具台: 'toolbench' };
        if (Object.hasOwn(desktop, name)) return '/glrich/desktop/' + desktop[name];
    }
    return Object.hasOwn(paths, name) ? paths[name] : undefined;
}

export function workspaceNavigationCommand(input: string) {
    const text = input.trim().replace(/[。！!]+$/u, '');
    const market = /^(?:请|帮我)?\s*(?:(?:打开|进入|前往|查看)\s*模板(?:市场|库)[，,\s]*(?:并|然后|再)?\s*|在\s*模板(?:市场|库)(?:中|里)?\s*)(?:搜索|检索|查找)\s*(.{1,128})$/u.exec(text)
        ?? /^(?:请|帮我)?\s*(?:搜索|检索|查找)\s*(.{1,124}模板[」”"]?)$/u.exec(text);
    if (market && !/[，,。；;\n]|(?:并|然后|再)(?:使用|创建|复制|套用|发布)/u.test(market[1])) {
        const phrase = market[1].trim();
        const exact = /^(?:「(.+)」|“(.+)”|"(.+)")$/u.exec(phrase);
        const keyword = (exact ? exact[1] ?? exact[2] ?? exact[3] :
            phrase.replace(/(?:相关(?:的)?(?:驾驶舱|大屏|看板)?|的?)模板$/u, '')).trim();
        if (keyword) return { target: '模板市场', path: templateMarketSearchPath(keyword) };
    }
    const match = /^(?:请|帮我)?\s*(?:打开|进入|前往|查看)\s*(.{1,30})$/u.exec(text);
    const path = match && workspacePagePath(match[1]);
    return match && path ? { target: match[1], path } : undefined;
}

export function templateMarketSearchPath(keyword?: unknown) {
    if (keyword !== undefined && (typeof keyword !== 'string' || !keyword.trim() || keyword.trim().length > 128)) {
        throw new Error('请提供 1–128 字的模板搜索关键词');
    }
    return typeof keyword === 'string' ? templateMarketPath + '?' + new URLSearchParams({ keyword: keyword.trim() }) : templateMarketPath;
}

export async function openTemplateMarket(keyword: unknown, visit: (path: string) => Promise<void>) {
    await visit(templateMarketSearchPath(keyword));
    return { accepted: true, message: keyword ? '已打开模板市场并按关键词筛选' : '已打开模板市场' };
}
