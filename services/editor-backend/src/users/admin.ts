export function isPlatformSuperAdmin(user: {
  username?: string;
  isSuperAdmin?: number | boolean;
}): boolean {
  return (
    user.isSuperAdmin === 1 ||
    user.isSuperAdmin === true ||
    String(user.username || '').toLowerCase() === 'admin'
  );
}
