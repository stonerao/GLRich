import type { CompatPageRole } from '../../../projects/page-operations';

export type ResponsiveComponentOverride = {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  hide?: boolean;
};

export type ResponsiveProfile = {
  key: string;
  name: string;
  width: number;
  height: number;
  previewScaleType?: string;
  componentOverrides?: Record<string, ResponsiveComponentOverride>;
};

export type CompatPageFolder = {
  id: string;
  name: string;
  parentId?: string | null;
  order?: number;
};

export type CollaboratorPermission = 'VIEW' | 'EDIT';
export type CollaboratorTargetType = 'REGION' | 'DEPT' | 'ROLE' | 'USER';
export type CompatProjectPermission = 'OWNER' | 'EDIT' | 'VIEW' | 'ADMIN';

export type CompatCollaborator = {
  id: string;
  projectId: string;
  targetType: CollaboratorTargetType;
  targetTypeName: string;
  targetId: string;
  targetName: string;
  permissionType: CollaboratorPermission;
  permissionTypeName: string;
  status: number;
  remark?: string;
  invitedBy: string;
  invitedByName: string;
  createTime: string;
  roleGrantConfirmed?: boolean;
};

export type CompatPageShare = {
  id: string;
  sourcePageId: string;
  pageUid: string;
  pageName: string;
  defaultUrl: string;
  shortCode?: string;
  shortUrl?: string;
  hasPassword: boolean;
  visitCount: number;
  status: number;
  password?: string;
  isHome?: boolean;
  pageRole?: CompatPageRole;
};

export type CompatShare = {
  id: string;
  projectId: string;
  projectName: string;
  coverImage?: string;
  shareCode: string;
  shareUrl: string;
  shareName?: string;
  password?: string;
  hasPassword: boolean;
  expireTime?: string;
  visitCount: number;
  maxVisitCount?: number;
  status: number;
  version: number;
  versionRemark?: string;
  publishTime: string;
  createTime: string;
  updateTime: string;
  createBy: string;
  pageShares: CompatPageShare[];
  tokens?: string[];
};
