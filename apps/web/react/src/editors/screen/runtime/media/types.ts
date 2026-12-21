export type MediaProtocol = 'file' | 'hls' | 'flv' | 'simulation'
export interface MediaSimulation {
  ref: string
  label: string
  preset?: 'generic' | 'alumina'
  updatedAt?: string | number
  connection?: string
  alarmCount?: number
}
export interface MediaAuth {
  authMode: 'none' | 'bearer' | 'basic' | 'custom'
  authToken: string
  username: string
  password: string
  customHeaders: Array<{ key: string; value: string }>
  withCredentials: boolean
}
export interface MediaOptions extends MediaAuth {
  url: string
  protocol: MediaProtocol
  live: boolean
  autoplay: boolean
  muted: boolean
  loop: boolean
  controls: boolean
  fit: 'contain' | 'cover' | 'fill' | 'none' | 'scale-down'
  poster: string
  autoReconnect: boolean
  reconnectInterval: number
  reconnectMaxCount: number
  connectTimeout: number
  simulation?: MediaSimulation
}
export type MediaStatus = 'idle' | 'missing' | 'connecting' | 'playing' | 'paused' | 'ended' | 'blocked' | 'retrying' | 'error'
export interface MediaState { status: MediaStatus; message: string; attempt: number }
export const mediaDefaults: MediaOptions = {
  url: '', protocol: 'file', live: false, autoplay: true, muted: true, loop: false, controls: false,
  fit: 'contain', poster: '', authMode: 'none', authToken: '', username: '', password: '', customHeaders: [], withCredentials: false,
  autoReconnect: true, reconnectInterval: 3000, reconnectMaxCount: 3, connectTimeout: 15000
}
export function mediaHeaders(options: MediaAuth) {
  const headers: Record<string, string> = {}
  const set = (key: string, value: string) => {
    const previous = Object.keys(headers).find(name => name.toLowerCase() === key.toLowerCase())
    if (previous) delete headers[previous]
    headers[key] = value
  }
  for (const item of options.customHeaders) if (item.key.trim() && item.value.trim()) set(item.key.trim(), item.value.trim())
  if (options.authMode === 'bearer' && options.authToken.trim()) set('Authorization', `Bearer ${options.authToken.trim()}`)
  else if (options.authMode === 'basic' && options.username.trim()) set('Authorization', `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`${options.username}:${options.password}`)))}`)
  else if (options.authMode === 'custom' && options.authToken.trim()) set('Authorization', options.authToken.trim())
  return headers
}
