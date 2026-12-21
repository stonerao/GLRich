import { lazy, Suspense, useState, type ComponentType } from 'react';
import { createBrowserRouter, createRoutesFromElements, Route, RouterProvider } from 'react-router-dom';
import { UIProvider } from '@w3d/ui';
import { AuthProvider, RequireAuth } from './auth';
import { WorkspaceLanding, WorkspaceShell } from './WorkspaceShell';
import { LegacyReloadRoute, LegacyTemplateRoute } from './LegacyRoutes';
import { standaloneExportPayload } from '../runtime/export-payload';
import { AppThemeContext, useStoredAppTheme } from './theme';
import { useAppAccent } from '../features/settings/colors/store';
import { accentStyle } from '../features/settings/colors/model';
import { ErrorPage, RouteFailure } from './ErrorPage';
import { RouteLayout, RouteLoading } from './RouteLoading';
import { loadSceneProject, loadScreenPreview, loadScreenProject, shouldLoadScreenPreview, shouldLoadScreenProject } from './editor-loaders';
import { desktopAgentAvailable, desktopExtensionsAvailable } from '../desktop/tabs';

function loadPage(load: () => Promise<ComponentType>) {
    return async () => ({ Component: await load() });
}

const LoginPage = loadPage(() => import('../features/auth/LoginPage').then(module => module.LoginPage));
const AuthenticatedLayout = loadPage(async () => {
    const { AgentLayout } = await import('../features/agent/Provider');
    return () => <RequireAuth><AgentLayout /></RequireAuth>;
});
const ProjectHub = loadPage(() => import('../features/projects/ProjectHub').then(module => module.ProjectHub));
const UILibrary = loadPage(() => import('../features/ui/UILibrary').then(module => module.UILibrary));
const loadScreenEditor = () => import('../editors/screen/EditorRoute');
const EditorRoute = loadPage(() => loadScreenEditor().then(module => module.EditorRoute));
const SourceEditorRoute = loadPage(async () => { const { EditorRoute: Editor } = await loadScreenEditor(); return () => <Editor sourceEditor />; });
const ScreenPreviewRoute = loadPage(() => import('../editors/screen/ProjectRoute').then(module => module.ScreenProjectRoute));
const W3DEditorRoute = loadPage(() => import('../editors/w3d/EditorRoute').then(module => module.W3DEditorRoute));
const W3DPreviewRoute = loadPage(() => import('../editors/w3d/preview/Route').then(module => module.W3DPreviewRoute));
const StandalonePreview = lazy(() => import('../runtime/StandalonePreview').then(module => ({ default: module.StandalonePreview })));
const DatasetLibrary = loadPage(() => import('../features/data/Library').then(module => module.DatasetLibrary));
const ModelEditorRoute = loadPage(() => import('../features/data/models/EditorRoute').then(module => module.ModelEditorRoute));
const AccessLibrary = loadPage(() => import('../features/data/access/Library').then(module => module.AccessLibrary));
const AccessEditorRoute = loadPage(() => import('../features/data/access/EditorRoute').then(module => module.AccessEditorRoute));
const FileImport = loadPage(() => import('../features/data/access/FileImport').then(module => module.FileImport));
const FileSourceRoute = loadPage(() => import('../features/data/access/files/Route').then(module => module.FileSourceRoute));
const HttpSourceCreateRoute = loadPage(() => import('../features/data/access/http/CreateRoute').then(module => module.HttpSourceCreateRoute));
const CustomLibraryRoute = loadPage(() => import('../features/custom-components/Library').then(module => module.CustomLibraryRoute));
const CombinationLibraryRoute = loadPage(() => import('../features/component-combinations/Library').then(module => module.CombinationLibraryRoute));
const CombinationEditorRoute = loadPage(() => import('../features/component-combinations/Editor').then(module => module.CombinationEditorRoute));
const OrganizationRoute = loadPage(() => import('../features/organization/Page').then(module => module.OrganizationRoute));
const AIManagementRoute = loadPage(() => import('../features/ai-management/Page').then(module => module.AIManagementRoute));
const OperationLogRoute = loadPage(() => import('../features/operation-logs/Page').then(module => module.OperationLogRoute));
const BugManagementRoute = loadPage(() => import('../features/bug-reports/Page').then(module => module.BugManagementRoute));
const FontManagementRoute = loadPage(() => import('../features/fonts/Page').then(module => module.FontManagementRoute));
const ResourceManagementRoute = loadPage(() => import('../features/media/ResourcePage').then(module => module.ResourceManagementRoute));
const TemplateMarket = loadPage(() => import('../features/projects/templates/Market').then(module => module.TemplateMarket));
const CommunityPage = loadPage(() => import('../features/projects/community/Page').then(module => module.CommunityPage));
const ProjectReleasesRoute = loadPage(() => import('../features/projects/releases/Route').then(module => module.ProjectReleasesRoute));
const ProjectSharesRoute = loadPage(() => import('../features/projects/shares/Route').then(module => module.ProjectSharesRoute));
const CollaboratorApprovalRoute = loadPage(() => import('../features/projects/ApprovalRoute').then(module => module.CollaboratorApprovalRoute));
const PageApprovalRoute = loadPage(() => import('../features/projects/ApprovalRoute').then(module => module.PageApprovalRoute));
const ProjectDeleteApprovalRoute = loadPage(() => import('../features/projects/ApprovalRoute').then(module => module.ProjectDeleteApprovalRoute));
const AssetDeleteApprovalRoute = loadPage(() => import('../features/projects/ApprovalRoute').then(module => module.AssetDeleteApprovalRoute));
const LibraryApprovalRoute = loadPage(() => import('../features/projects/ApprovalRoute').then(module => module.LibraryApprovalRoute));
const PublicShareRoute = loadPage(() => import('../features/projects/shares/public/Route').then(module => module.PublicShareRoute));
const ShortShareRoute = loadPage(() => import('../features/projects/shares/public/Route').then(module => module.ShortShareRoute));

let router: ReturnType<typeof createBrowserRouter> | undefined;
function workspaceRouter() {
    return router ??= createBrowserRouter(createRoutesFromElements(<Route element={<RouteLayout />} hydrateFallbackElement={<RouteLoading />} errorElement={<RouteFailure />}>
        <Route path="/glrich/login" lazy={LoginPage} />
        <Route path="/ui" lazy={UILibrary} />
        <Route path="/ui-library" lazy={UILibrary} />
        <Route path="/error/403" element={<ErrorPage status={403} />} />
        <Route path="/error/404" element={<ErrorPage status={404} />} />
        <Route path="/error/500" element={<ErrorPage status={500} />} />
        <Route path="/glrich/share/:shareCode" lazy={PublicShareRoute} />
        <Route path="/view/share/:shareCode" lazy={PublicShareRoute} />
        <Route path="/s/:code" lazy={ShortShareRoute} />
        <Route lazy={AuthenticatedLayout}>
        <Route path="/glrich/chart/home/:projectId/*" lazy={EditorRoute} loader={loadScreenProject} shouldRevalidate={shouldLoadScreenProject} />
        <Route path="/glrich/chart/edit/:projectId" lazy={SourceEditorRoute} loader={loadScreenProject} shouldRevalidate={shouldLoadScreenProject} />
        <Route path="/glrich/chart/preview/:projectId/*" lazy={ScreenPreviewRoute} loader={loadScreenPreview} shouldRevalidate={shouldLoadScreenPreview} />
        <Route path="/glrich/w3d-editor/:projectId" lazy={W3DEditorRoute} loader={loadSceneProject}
            shouldRevalidate={({ currentParams, nextParams }) => currentParams.projectId !== nextParams.projectId} />
        <Route path="/glrich/w3d-preview/:projectId" lazy={W3DPreviewRoute} />
        <Route path="/glrich/component-combination/editor/:id" lazy={CombinationEditorRoute} />
        <Route path="/reload" element={<LegacyReloadRoute />} />
        <Route path="/redirect/*" element={<ErrorPage status={404} />} />
        <Route element={<RequireAuth><WorkspaceShell /></RequireAuth>}>
            <Route path="/" element={<WorkspaceLanding />} />
            <Route path="/glrich" element={<WorkspaceLanding />} />
            <Route path="/glrich/chart/home" element={<WorkspaceLanding />} />
            <Route path="/glrich/items" lazy={ProjectHub} />
            <Route path="/glrich/my-template" element={<LegacyTemplateRoute />} />
            <Route path="/glrich/template-market" lazy={TemplateMarket} />
            <Route path="/glrich/community-center" lazy={CommunityPage} />
            <Route path="/glrich/releases/:projectId?" lazy={ProjectReleasesRoute} />
            <Route path="/glrich/shares/:projectId?" lazy={ProjectSharesRoute} />
            <Route path="/glrich/collaborators/:projectId" lazy={CollaboratorApprovalRoute} />
            <Route path="/glrich/page-approvals/:projectId" lazy={PageApprovalRoute} />
            <Route path="/glrich/project-approvals/:projectId" lazy={ProjectDeleteApprovalRoute} />
            <Route path="/glrich/asset-approvals/:projectId" lazy={AssetDeleteApprovalRoute} />
            <Route path="/glrich/library-approvals" lazy={LibraryApprovalRoute} />
            <Route path="/glrich/custom-component" lazy={CustomLibraryRoute} />
            <Route path="/glrich/component-combination" lazy={CombinationLibraryRoute} />
            {desktopExtensionsAvailable() && <Route path="/glrich/desktop/extensions" lazy={loadPage(() => import('../desktop/extensions/Page').then(module => module.ExtensionsPage))} />}
            {desktopAgentAvailable() && <Route path="/glrich/desktop/providers" lazy={loadPage(() => import('../desktop/library/Providers').then(module => module.Providers))} />}
            {desktopAgentAvailable() && <Route path="/glrich/desktop/skills" lazy={loadPage(() => import('../desktop/library/Skills').then(module => module.Skills))} />}
            {desktopExtensionsAvailable() && <Route path="/glrich/desktop/toolbench" element={<main aria-label="工具台" />} />}
            <Route path="/glrich/organization" lazy={OrganizationRoute} />
            <Route path="/glrich/ai-management" lazy={AIManagementRoute} />
            <Route path="/glrich/operation-log" lazy={OperationLogRoute} />
            <Route path="/glrich/bug-management" lazy={BugManagementRoute} />
            <Route path="/glrich/font-management" lazy={FontManagementRoute} />
            <Route path="/glrich/resource-management" lazy={ResourceManagementRoute} />
            <Route path="/glrich/datamanagement" lazy={DatasetLibrary} />
            <Route path="/glrich/data-query-test" lazy={DatasetLibrary} />
            <Route path="/glrich/datamodel" lazy={DatasetLibrary} />
            <Route path="/glrich/datamodel/list" lazy={DatasetLibrary} />
            <Route path="/glrich/data-management" lazy={DatasetLibrary} />
            <Route path="/glrich/datamanagement/model/:modelId" lazy={ModelEditorRoute} />
            <Route path="/glrich/datamanagement/modeling/:kind" lazy={ModelEditorRoute} />
            <Route path="/glrich/graphical-modeling" lazy={ModelEditorRoute} />
            <Route path="/glrich/sql-modeling" lazy={ModelEditorRoute} />
            <Route path="/glrich/api-model/create" lazy={ModelEditorRoute} />
            <Route path="/glrich/dataaccess" lazy={DatasetLibrary} />
            <Route path="/glrich/dataaccess/manage" lazy={AccessLibrary} />
            <Route path="/glrich/data-access" lazy={DatasetLibrary} />
            <Route path="/glrich/datasource" lazy={AccessLibrary} />
            <Route path="/glrich/datasource/list" lazy={AccessLibrary} />
            <Route path="/glrich/dataaccess/new" lazy={AccessEditorRoute} />
            <Route path="/glrich/dataaccess/edit/:accessId" lazy={AccessEditorRoute} />
            <Route path="/glrich/dataaccess/import-file" lazy={FileImport} />
            <Route path="/glrich/dataaccess/file/:sourceId" lazy={FileSourceRoute} />
            <Route path="/glrich/file-datasource/create" lazy={FileImport} />
            <Route path="/glrich/file-datasource/edit/:sourceId" lazy={FileSourceRoute} />
            <Route path="/glrich/api-datasource/create" lazy={HttpSourceCreateRoute} />
        </Route>
        </Route>
        <Route path="*" element={<ErrorPage status={404} />} />
    </Route>), { basename: import.meta.env.BASE_URL.replace(/\/$/, '') });
}

function WorkspaceRouter() {
    const [instance] = useState(workspaceRouter);
    return <RouterProvider router={instance} />;
}

export function App() {
    const accent = useAppAccent();
    const [portal, setPortal] = useState<HTMLDivElement | null>(null);
    const appearance = useStoredAppTheme(), { theme } = appearance;
    const standalone = standaloneExportPayload();
    return <div className="mogl-app" data-mogl-theme={theme} style={accentStyle(accent, theme)}><AppThemeContext value={appearance}><UIProvider portalContainer={portal}>
        {standalone ? <Suspense fallback={<RouteLoading />}><StandalonePreview payload={standalone} /></Suspense> :
        <AuthProvider><Suspense fallback={<RouteLoading />}><WorkspaceRouter /></Suspense></AuthProvider>}
        <div className="mogl-portal" ref={setPortal} />
    </UIProvider></AppThemeContext></div>;
}
