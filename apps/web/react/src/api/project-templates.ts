import { requestData } from './client';
import type { PageResult } from './projects';
import type { CreateProjectFromTemplateDTO, CreateProjectFromTemplateResult, CreateProjectTemplateDTO, ProjectTemplate, ProjectTemplateDetail, QueryProjectTemplateDTO, UpdateProjectTemplateDTO } from './types/projectTemplate';

export type { CreateProjectFromTemplateResult, ProjectTemplate, ProjectTemplateDetail, QueryProjectTemplateDTO };
export const fetchProjectTemplates = (params: QueryProjectTemplateDTO, signal?: AbortSignal) =>
    requestData<PageResult<ProjectTemplate> & { canManageBuiltins?: boolean }>('/project-template/list', { params, signal });
export const fetchProjectTemplate = (id: string, signal?: AbortSignal) =>
    requestData<ProjectTemplateDetail>('/project-template/detail', { params: { id }, signal });
export const createProjectTemplate = (data: CreateProjectTemplateDTO) =>
    requestData<ProjectTemplate>('/project-template/create', { method: 'POST', data });
export const updateProjectTemplate = (data: UpdateProjectTemplateDTO) =>
    requestData<ProjectTemplate>('/project-template/update', { method: 'POST', data });
export const deleteProjectTemplate = (id: string) =>
    requestData('/project-template/delete', { method: 'POST', params: { id } });
export const createProjectFromTemplate = (data: CreateProjectFromTemplateDTO) =>
    requestData<CreateProjectFromTemplateResult>('/project-template/create-project', { method: 'POST', data, timeout: 600000 });
