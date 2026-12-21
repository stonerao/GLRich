import type { AxiosRequestConfig } from 'axios';
import { requestData } from './client';
import { standaloneApiBaseUrl } from '../runtime/export-payload';

export const getIndustrial = <T,>(path: string, params?: AxiosRequestConfig['params'], config?: AxiosRequestConfig) => requestData<T>(path, { ...config, params, ...(standaloneApiBaseUrl() ? { baseURL: standaloneApiBaseUrl() } : {}) });
export const postIndustrial = <T,>(path: string, data?: unknown, params?: AxiosRequestConfig['params'], config?: AxiosRequestConfig) => requestData<T>(path, { ...config, method: 'POST', data, params, ...(standaloneApiBaseUrl() ? { baseURL: standaloneApiBaseUrl() } : {}) });
