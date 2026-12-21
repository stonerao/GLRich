export function createMediaBudget() {
  let allowed = new Set<string>()
  const owners = new Map<string, () => void>()
  return {
    update(keys: Set<string>) {
      allowed = keys
      // 先释放被移出的通道，再允许新画面建立连接，避免切流时短暂超过预算。
      for (const [key, revoke] of owners) if (!allowed.has(key)) { owners.delete(key); revoke() }
    },
    acquire(key: string, revoke: () => void): (() => void) | null {
      if (!allowed.has(key)) return null
      owners.get(key)?.()
      owners.set(key, revoke)
      return () => { if (owners.get(key) === revoke) owners.delete(key) }
    }
  }
}
export type MediaBudget = ReturnType<typeof createMediaBudget>
