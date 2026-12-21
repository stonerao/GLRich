import { fetchCommunity, type CommunityItem } from '../../../api/project-community';
import { readToken } from '../../../api/client';
import type { AgentHost } from '@w3d/agent-react/core/types';
import { openTemplateMarket, templateMarketTool, workspaceNavigationCommand, workspacePagePath } from '../../agent/hosts/workspace-pages';

export function communityAgentHost(options: { route: string; search(value: string): void; refresh(): void; preview(item: CommunityItem): void; copy(item: CommunityItem): void; visit(path: string): Promise<void>; active(): boolean }): AgentHost {
    const target = (value: unknown) => {
        if (typeof value !== 'string' || !value.trim() || value.trim().length > 128) throw Error('请指定社区作品名称');
        return value.trim();
    };
    const resolve = async (reference: string, signal?: AbortSignal) => {
        const name = target(reference), token = readToken(), response = await fetchCommunity({ pageNum: 1, pageSize: 100, keyword: name }, signal);
        signal?.throwIfAborted();
        if (!options.active() || readToken() !== token) throw Error('社区页面或登录身份已变化，请重新发送命令');
        const query = name.toLocaleLowerCase(), exact = response.records.filter(item => item.title.trim().toLocaleLowerCase() === query);
        const matches = exact.length ? exact : response.records.filter(item => item.title.toLocaleLowerCase().includes(query));
        if (response.total > response.records.length || matches.length !== 1) throw Error(matches.length || response.total > response.records.length ? '匹配到多个社区作品，请提供完整名称' : '没有匹配的社区作品');
        return matches[0];
    };
    const perform = async (action: 'search' | 'preview' | 'copy', value: string, signal?: AbortSignal) => {
        signal?.throwIfAborted(); if (!options.active()) throw Error('社区页面或登录身份已变化，请重新发送命令');
        if (action === 'search') { options.search(target(value)); return '已筛选社区作品'; }
        const item = await resolve(value, signal);
        if (action === 'preview') { options.preview(item); return '已打开「' + item.title + '」的预览'; }
        options.copy(item); return '已打开「' + item.title + '」的复制窗口，请填写信息后提交';
    };
    return { key: 'community', label: '社区中心', shortcuts: [{ label: '刷新社区', input: '刷新社区作品' }],
        request: async input => ({ input, scope: 'PROJECT', context: { source: 'GLOBAL_CHAT', editorKind: 'project', route: options.route, availableActions: ['project.community_search', 'project.community_preview', 'project.community_copy_dialog', 'project.page_open', 'project.page_refresh', templateMarketTool] } }),
        local: async (input, signal) => {
            const text = input.trim().replace(/[。！!]+$/u, ''), navigation = workspaceNavigationCommand(text);
            if (navigation) { signal?.throwIfAborted(); if (!options.active()) throw Error('社区页面已关闭'); await options.visit(navigation.path); return '已跳转' + navigation.target + '，权限以页面显示为准。'; }
            if (/^(?:请|帮我)?刷新(?:社区|社区作品|社区中心)$/u.test(text)) { signal?.throwIfAborted(); if (!options.active()) throw Error('社区页面已关闭'); options.refresh(); return '已刷新社区作品'; }
            const match = /^(?:请|帮我)?(?:在)?社区(?:中心)?(?:搜索|查找|查询)(?:作品)?\s*(.+)$/u.exec(text) || /^(?:请|帮我)?(?:搜索|查找|查询)社区(?:作品)?\s*(.+)$/u.exec(text);
            if (match) return perform('search', match[1].trim().replace(/^[「“"]|[」”"]$/g, ''), signal);
            const open = /^(?:请|帮我)?(预览|复制)社区(?:作品)?\s*(.+)$/u.exec(text);
            return open ? perform(open[1] === '预览' ? 'preview' : 'copy', open[2].trim().replace(/^[「“"]|[」”"]$/g, ''), signal) : null;
        },
        execute: async (call, run, signal) => {
            signal.throwIfAborted(); if (call.riskLevel !== 'READ' || !options.active()) throw Error('社区界面操作缺少有效授权或页面已关闭');
            if (call.toolName === templateMarketTool) return openTemplateMarket(call.input.keyword, options.visit);
            if (call.toolName === 'project.page_open') { const path = workspacePagePath(target(call.input.target || call.input.name)); if (!path) throw Error('请指定支持的工作区页面'); await options.visit(path); return { accepted: true }; }
            if (call.toolName === 'project.page_refresh') { if (!options.active()) throw Error('社区页面已关闭'); options.refresh(); return { accepted: true }; }
            const action = call.toolName === 'project.community_search' ? 'search' : call.toolName === 'project.community_preview' ? 'preview' : call.toolName === 'project.community_copy_dialog' ? 'copy' : null;
            if (!action) throw Error('社区工具尚未接入：' + call.toolName);
            const reference = target(call.input.target);
            if (!run.input.toLocaleLowerCase().includes(reference.toLocaleLowerCase())) throw Error('请按原话明确社区作品名称');
            const message = await perform(action, reference, signal);
            return { accepted: true, message, ...(action === 'copy' ? { requiresFormSubmission: true } : {}) };
        } };
}
