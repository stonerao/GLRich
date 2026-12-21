import { createValueSignal } from '@w3d/screen-core'
import type { IndustrialRunContext } from './run'

interface PendingGesture {
  owner: string
  kind: 'fullscreen' | 'walk'
  message: string
  confirm(): unknown
  valid(): boolean
  release(): void
}

export function createIndustrialGestures() {
const industrialGesture = createValueSignal<PendingGesture | null>(null)
const industrialGestureError = createValueSignal('')

function prepareIndustrialGesture(gesture: Omit<PendingGesture, 'owner' | 'release'>, context: IndustrialRunContext) {
  context.signal.throwIfAborted()
  industrialGesture.value?.release()
  const releaseHold = context.retain('gesture')
  let released = false
  const entry: PendingGesture = { ...gesture, owner: context.owner, release: () => {
    if (released) return
    released = true
    context.signal.removeEventListener('abort', cancel)
    if (industrialGesture.value === entry) industrialGesture.value = null
    releaseHold()
  } }
  industrialGesture.value = entry
  industrialGestureError.value = ''
  const cancel = () => entry.release()
  context.signal.addEventListener('abort', cancel, { once: true })
  return { needsUserGesture: true, kind: gesture.kind, message: gesture.message }
}

async function confirmIndustrialGesture(event: MouseEvent) {
  const entry = industrialGesture.value
  if (!entry) return
  if (!event.isTrusted || !entry.valid()) { industrialGestureError.value = '需要在当前场景中真实点击确认'; return }
  try {
    // 调用发生在真实 click 的同步调用栈中，不能在申请全屏/鼠标锁定之前 await。
    const result = entry.confirm()
    await result
    entry.release()
  } catch (error) { industrialGestureError.value = (error as Error).message }
}

return { industrialGesture, industrialGestureError, prepareIndustrialGesture, confirmIndustrialGesture, dispose() { industrialGesture.value?.release(); industrialGestureError.value = ''; } };
}
export type IndustrialGestures = ReturnType<typeof createIndustrialGestures>;
