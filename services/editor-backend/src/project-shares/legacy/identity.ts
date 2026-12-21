export function legacyShareBelongsToProject(projectId: string, share: { projectId?: unknown }): boolean {
  return typeof share.projectId !== 'string' || !share.projectId || share.projectId === projectId;
}
