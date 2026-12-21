import { requestData } from './client';

export interface DatasetCategory { id: string; parentId: string | null; name: string }
export interface DatasetRef { kind: 'access' | 'model'; id: string }
const url = '/dataset-categories';

export const fetchCategories = (signal: AbortSignal) => requestData<DatasetCategory[]>(url, { signal });
export const createCategory = (name: string, parentId: string | null) =>
    requestData<DatasetCategory>(url, { method: 'post', data: { name, parentId } });
export const editCategory = (id: string, data: { name?: string; parentId?: string | null }) =>
    requestData<DatasetCategory>(url + '/' + encodeURIComponent(id), { method: 'patch', data });
export const deleteCategory = (id: string) => requestData<void>(url + '/' + encodeURIComponent(id), { method: 'delete' });
export const assignCategories = (items: DatasetRef[], categoryId: string | null) =>
    requestData<void>(url + '/assignments', { method: 'put', data: { items, categoryId } });
export const copyDatasets = (items: DatasetRef[], categoryId: string | null, requestId: string) =>
    requestData<DatasetRef[]>(url + '/datasets/copy', { method: 'post', data: { items, categoryId, requestId } });
export const deleteDatasets = (items: DatasetRef[]) =>
    requestData<void>(url + '/datasets/batch-delete', { method: 'post', data: { items } });
