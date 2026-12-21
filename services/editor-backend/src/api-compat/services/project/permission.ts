export function isSuperAdminUser(user: any) {
  return (
    user?.isSuperAdmin === true ||
    Number(user?.isSuperAdmin || 0) === 1 ||
    String(user?.username || '').toLowerCase() === 'admin'
  );
}
