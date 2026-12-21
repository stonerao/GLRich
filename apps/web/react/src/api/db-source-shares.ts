import { addSourceShare, fetchSourceShares, fetchSourceShareTargets, removeSourceShare, setSourceShareStatus } from './source-shares';
import type { SourceShare, SourceShareTarget, SourceShareTargets, SourceShareTargetType } from './source-shares';
export type DbShareTargetType = SourceShareTargetType;
export type DbShareTarget = SourceShareTarget;
export type DbShareTargets = SourceShareTargets;
export type DbSourceShare = SourceShare;
export const fetchDbShares = (sourceId: string, signal?: AbortSignal) =>
    fetchSourceShares('db', sourceId, signal);
export const fetchDbShareTargets = (sourceId: string, signal?: AbortSignal) =>
    fetchSourceShareTargets('db', sourceId, signal);
export const addDbShare = (sourceId: string, data: { targetType: DbShareTargetType; targetId: string; remark: string }) =>
    addSourceShare('db', sourceId, data);
export const setDbShareStatus = (sourceId: string, id: string, status: number) =>
    setSourceShareStatus('db', sourceId, id, status);
export const removeDbShare = (sourceId: string, id: string) =>
    removeSourceShare('db', sourceId, id);
