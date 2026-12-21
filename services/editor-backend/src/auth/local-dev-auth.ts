type LocalDevUserInput = {
  id?: string;
  username?: string;
  nickname?: string;
  email?: string;
  isSuperAdmin?: number | boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
};

type LocalDevAuthRequest = {
  headers?: {
    authorization?: string | string[];
  };
};

export type LocalDevUserContext = {
  id: string;
  username: string;
  nickname: string;
  email: string;
  isSuperAdmin: number;
  createdAt: Date | string;
  updatedAt: Date | string;
  isLocalDevAuth: true;
};

let localDevUserContext: LocalDevUserContext | null = null;

const truthy = (value?: string | number | boolean | null) => {
  return ['1', 'true', 'yes', 'on'].includes(
    String(value || '')
      .trim()
      .toLowerCase(),
  );
};

export const isLocalDevAuthEnabled = () => {
  return (
    process.env.NODE_ENV !== 'production' &&
    truthy(process.env.LOCAL_DEV_AUTH_ENABLED)
  );
};

export const getLocalDevAuthToken = () => {
  return String(process.env.LOCAL_DEV_AUTH_TOKEN || '').trim();
};

const getBearerToken = (request: LocalDevAuthRequest) => {
  const rawAuthorization = request.headers?.authorization;
  const authorization = Array.isArray(rawAuthorization)
    ? rawAuthorization[0] || ''
    : rawAuthorization || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || '';
};

export const isLocalDevAuthRequest = (request: LocalDevAuthRequest) => {
  const token = getLocalDevAuthToken();
  return (
    isLocalDevAuthEnabled() && !!token && getBearerToken(request) === token
  );
};

const createLocalDevUserContext = (
  user: LocalDevUserInput = {},
): LocalDevUserContext => {
  const now = new Date();
  const username = String(
    user.username || process.env.LOCAL_DEV_AUTH_USERNAME || 'admin',
  );

  return {
    id: String(user.id || process.env.LOCAL_DEV_AUTH_USER_ID || 'local-dev'),
    username,
    nickname: String(
      user.nickname || process.env.LOCAL_DEV_AUTH_NICKNAME || username,
    ),
    email: String(
      user.email || process.env.LOCAL_DEV_AUTH_EMAIL || 'admin@w3d.local',
    ),
    isSuperAdmin:
      user.isSuperAdmin === true || Number(user.isSuperAdmin ?? 1) === 1
        ? 1
        : 0,
    createdAt: user.createdAt || now,
    updatedAt: user.updatedAt || now,
    isLocalDevAuth: true,
  };
};

export const setLocalDevAuthUserContext = (user: LocalDevUserInput) => {
  localDevUserContext = createLocalDevUserContext(user);
};

export const getLocalDevAuthUserContext = () => {
  if (localDevUserContext) return localDevUserContext;
  if (!process.env.LOCAL_DEV_AUTH_USER_ID) return null;
  return createLocalDevUserContext();
};
