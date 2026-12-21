import { fetchProjects, type Project } from '../../../api/projects';
import { readToken } from '../../../api/client';
import type { AgentHost } from '@w3d/agent-react/core/types';
import { openTemplateMarket, templateMarketTool, workspaceNavigationCommand, workspacePagePath } from './workspace-pages';
export function projectAgentHost(options: { route: string; search: (value: string) => void; refresh: () => void; visit: (path: string) => Promise<void>; template: (project: Project) => void; community: (project: Project) => void; active?: () => boolean; importProject: () => void }): AgentHost {
    const search = (input: Record<string, unknown>) => String(input.keyword || input.query || input.target || input.name || input.id || '').trim();
    const url = (project: Project, preview: boolean) => (project.projectType === '3d' ? preview ? '/glrich/w3d-preview/' : '/glrich/w3d-editor/' : preview ? '/glrich/chart/preview/' : '/glrich/chart/home/') + encodeURIComponent(project.id);
    const resolveProject = async (target: string, signal?: AbortSignal, allowId = true) => {
        if (!target) throw new Error('请指定项目名称');
        const token = readToken(), response = await fetchProjects({ pageNum: 1, pageSize: 100, projectName: target }, signal);
        signal?.throwIfAborted();
        if (readToken() !== token) throw new Error('登录身份已变化，请重新发送项目命令');
        const exact = response.records.filter(project => allowId && project.id === target || project.projectName === target);
        const found = exact.length ? exact : allowId ? response.records : response.records.filter(project => project.projectName.toLocaleLowerCase().includes(target.toLocaleLowerCase()));
        if (response.total > response.records.length || found.length !== 1) throw new Error(found.length || response.total > response.records.length ? '匹配到多个项目，请提供完整名称' : '没有匹配的项目');
        return found[0];
    };
    const openTemplate = (project: Project) => {
        if (!project.currentPublishedVersionNo || !['OWNER', 'EDIT'].includes(project.currentUserPermission || '')) throw new Error('仅已发布且有编辑权限的项目可设为模板');
        options.template(project);
    };
    const openCommunity = (project: Project) => {
        if (options.active && !options.active()) throw new Error('项目页面或登录身份已变化，请重新发送命令');
        if (!project.currentPublishedVersionNo || !['OWNER', 'EDIT'].includes(project.currentUserPermission || '')) throw new Error('仅已发布且有编辑权限的项目可提交到社区');
        options.community(project);
    };
    const openReleases = async (project: Project) => {
        if (!['OWNER', 'EDIT'].includes(project.currentUserPermission || '')) throw new Error('当前项目没有版本管理权限');
        await options.visit('/glrich/releases/' + encodeURIComponent(project.id));
    };
    return { key: 'project-hub', label: '项目中枢', shortcuts: [{ label: '导入项目', input: '打开导入项目窗口' }], request: async input => ({ input, scope: 'PROJECT', context: { source: 'GLOBAL_CHAT', editorKind: 'project', route: options.route, availableActions: ['project.refresh', 'project.search', 'project.open', 'project.preview', 'project.template', templateMarketTool, 'project.community_submit_dialog', 'project.release_manager', 'project.import_dialog', 'project.page_open', 'project.page_search', 'project.page_refresh'] } }),
        local: async (input, signal) => {
            const command = input.trim().replace(/[\s。！？!?]+/g, '');
            if (/^(?:请|帮我|我要)?(?:打开)?(?:导入项目|项目导入)(?:窗口|对话框)?$/.test(command)) {
                signal?.throwIfAborted(); options.importProject(); return '已打开导入项目窗口，请选择文件后提交。';
            }
            const navigation = workspaceNavigationCommand(input);
            if (navigation) {
                signal?.throwIfAborted();
                await options.visit(navigation.path);
                return '已跳转' + navigation.target + '，权限以页面显示为准。';
            }
            if (/^(?:刷新项目|刷新列表|刷新项目列表)$/.test(input.trim())) { options.refresh(); return '已刷新项目列表'; }
            const communityMatch = /^(?:将|把)(?:项目)?(.+?)(?:提交到社区|发布到社区|提交社区)(?:中心)?$/.exec(input.trim());
            if (communityMatch) {
                const project = await resolveProject(communityMatch[1].trim().replace(/^[「“"]|[」”"]$/g, '').trim(), signal, false);
                openCommunity(project); return '已打开「' + project.projectName + '」的社区提交窗口，请填写信息后提交。';
            }
            const releaseMatch = /^(?:打开|查看)(?:项目)?(.+?)(?:的)?版本管理$/.exec(input.trim());
            if (releaseMatch) {
                const project = await resolveProject(releaseMatch[1].trim().replace(/^[「“"]|[」”"]$/g, '').trim(), signal);
                await openReleases(project);
                return '已打开「' + project.projectName + '」的版本管理。';
            }
            const match = /^(?:将|把)(?:项目)?(.+?)(?:设为模板|保存为模板|保存成模板)$/.exec(input.trim());
            if (!match) return null;
            const project = await resolveProject(match[1].trim().replace(/^[「“"]|[」”"]$/g, '').trim(), signal);
            openTemplate(project);
            return '已打开「' + project.projectName + '」的设为模板窗口，请填写信息后创建。';
        },
        execute: async (call, run, signal) => {
            signal.throwIfAborted(); const target = search(call.input);
            if (call.toolName === templateMarketTool && call.riskLevel === 'READ') return openTemplateMarket(call.input.keyword, options.visit);
            if (call.toolName === 'project.import_dialog') { options.importProject(); return { accepted: true, requiresFormSubmission: true, message: '已打开导入窗口，请选择文件后提交。' }; }
            if (['project.refresh', 'project.page_refresh'].includes(call.toolName)) { options.refresh(); return { accepted: true }; }
            if (['project.search', 'project.page_search'].includes(call.toolName)) { options.search(target); return { accepted: true, keyword: target }; }
            if (call.toolName === 'project.page_open') {
                const path = workspacePagePath(target);
                if (!path) throw new Error('请指定支持的工作区页面'); await options.visit(path); return { accepted: true, target };
            }
            if (['project.open', 'project.preview', 'project.template', 'project.community_submit_dialog', 'project.release_manager'].includes(call.toolName)) {
                if (call.toolName === 'project.community_submit_dialog' && call.riskLevel !== 'READ') throw new Error('社区界面操作缺少有效授权');
                if (call.toolName === 'project.community_submit_dialog' && (!target || !run.input.toLocaleLowerCase().includes(target.toLocaleLowerCase()))) throw new Error('请按原话明确项目名称');
                const project = await resolveProject(target, signal, call.toolName !== 'project.community_submit_dialog');
                if (call.toolName === 'project.template') openTemplate(project);
                else if (call.toolName === 'project.community_submit_dialog') openCommunity(project);
                else if (call.toolName === 'project.release_manager') await openReleases(project);
                else await options.visit(url(project, call.toolName === 'project.preview'));
                return { accepted: true, projectId: project.id, projectName: project.projectName, ...(['project.template', 'project.community_submit_dialog'].includes(call.toolName) ? { requiresFormSubmission: true } : {}) };
            }
            throw new Error('项目工具尚未接入：' + call.toolName);
        } };
}
