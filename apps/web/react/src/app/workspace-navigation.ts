import { BookOpen, Bot, Boxes, Bug, Cpu, Database, FolderKanban, FolderOpen, LayoutTemplate, Puzzle, ScrollText, Settings2, Share2, Store, Type, Wrench, type LucideIcon } from 'lucide-react';

interface WorkspaceEntry {
    path: string;
    label: string;
    icon: LucideIcon;
    permissions: readonly string[];
    shared?: boolean;
    desktop?: boolean;
    desktopAgent?: boolean;
    related?: RegExp;
}

export const workspaceNavigation: readonly WorkspaceEntry[] = [
    { path: '/glrich/items', label: '项目中枢', icon: FolderKanban, permissions: ['project:list'], related: /^\/glrich\/releases(?:\/|$)/ },
    { path: '/glrich/template-market', label: '模板市场', icon: LayoutTemplate, permissions: ['project:list'] },
    { path: '/glrich/community-center', label: '社区中心', icon: Store, permissions: ['project:list'] },
    { path: '/glrich/shares', label: '发布管理', icon: Share2, permissions: ['publish:manage'] },
    { path: '/glrich/resource-management', label: '资源管理', icon: FolderOpen, permissions: ['project:list'] },
    { path: '/glrich/datamanagement', label: '数据集', icon: Database, permissions: ['datamanagement:model', 'datamanagement:manage'], shared: true,
        related: /^\/glrich\/(?:datamodel|datamanagement|data-management|data-query-test|graphical-modeling|sql-modeling|api-model|api-datasource|dataaccess|data-access|datasource|file-datasource)(?:\/|$)/ },
    { path: '/glrich/font-management', label: '字体管理', icon: Type, permissions: ['datamanagement:font'] },
    { path: '/glrich/custom-component', label: '自定义组件', icon: Boxes, permissions: ['customComponent:manage'], shared: true },
    { path: '/glrich/component-combination', label: '组件组合', icon: Boxes, permissions: ['componentCombination:manage'], shared: true },
    { path: '/glrich/desktop/extensions', label: '插件扩展', icon: Puzzle, permissions: [], shared: true, desktop: true },
    { path: '/glrich/desktop/skills', label: '技能库', icon: BookOpen, permissions: [], shared: true, desktopAgent: true },
    { path: '/glrich/desktop/providers', label: '模型供应商', icon: Cpu, permissions: [], shared: true, desktopAgent: true },
    { path: '/glrich/desktop/toolbench', label: '工具台', icon: Wrench, permissions: [], shared: true, desktop: true },
    { path: '/glrich/organization', label: '平台管理', icon: Settings2, permissions: ['platform:manage', 'organization:user', 'organization:role'] },
    { path: '/glrich/ai-management', label: 'AI 管理', icon: Bot, permissions: ['platform:manage'] },
    { path: '/glrich/operation-log', label: '使用日志', icon: ScrollText, permissions: ['operationLog:manage'] },
    { path: '/glrich/bug-management', label: 'Bug 管理', icon: Bug, permissions: ['bug:manage'] }
];
