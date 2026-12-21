export const communityProjectType = (type?: string) => type === '2d' ? '二维可视化' : type === '3d' ? '三维场景' : type || '未知类型';
