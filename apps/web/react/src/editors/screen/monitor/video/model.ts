import type { AnalysisRow } from '@w3d/screen-core'
import { entityKey } from '../data'
import { monitorFields } from '../samples'
import type { MonitorFields, MonitorOption } from '../types'
import type { MediaAuth, MediaOptions, MediaProtocol } from '../../runtime/media/types'
import { cameraPlaybackAuth, type CameraSource } from './source'

export interface VideoFields extends MonitorFields { channel: string; url: string; protocol: string; poster: string; auth: string; resource: string; sceneFeature: string; sceneEntity: string }
export interface VideoWallOption extends Omit<MonitorOption, 'fields'> {
  sourceMode?: 'dataset' | 'industrial'
  fields: VideoFields
  layout: 'single' | 'quad' | 'nine'
  maxConcurrent: number
  editorAutoPlay: boolean
  followSelection: boolean
  slots: unknown[]
  currentChannel: unknown
  playback: MediaOptions
  linkScene?: boolean
  sceneRef?: string
}
export interface VideoChannel { key: string; ref: string | number; name: string; row: AnalysisRow; media: MediaOptions; problem: string }
export const videoFields: VideoFields = { ...monitorFields, channel: 'channel', url: 'url', protocol: 'protocol', poster: 'poster', auth: 'auth', resource: 'resourceId', sceneFeature: 'sceneFeature', sceneEntity: 'sceneEntity' }
export function videoSelectionRow(row: AnalysisRow, fields: VideoFields): AnalysisRow {
  return Object.fromEntries([fields.entity, fields.channel, fields.name, fields.sceneFeature, fields.sceneEntity].filter(Boolean).map(field => [field, row[field]]))
}
export const wallLayouts = [{ label: '单画面', value: 'single', count: 1 }, { label: '四分屏', value: 'quad', count: 4 }, { label: '九分屏', value: 'nine', count: 9 }] as const
export function videoChannels(rows: AnalysisRow[], option: VideoWallOption, fromCamera = false): VideoChannel[] {
  const seen = new Set<string>()
  return rows.map(row => {
    const ref = row[option.fields.channel], key = entityKey(ref)
    if (key === null || seen.has(key)) throw new Error('视频通道引用必须唯一且非空')
    seen.add(key)
    const rawUrl = row[option.fields.url], url = typeof rawUrl === 'string' ? rawUrl.trim() : ''
    const rawProtocol = row[option.fields.protocol]
    const protocol = rawProtocol === null || rawProtocol === undefined || rawProtocol === '' ? (/\.m3u8(?:[?#]|$)/i.test(url) ? 'hls' : /\.flv(?:[?#]|$)/i.test(url) ? 'flv' : 'file') : rawProtocol
    let problem = rawUrl !== undefined && rawUrl !== null && typeof rawUrl !== 'string' ? '视频地址必须是字符串' : ''
    if (!['file', 'hls', 'flv', 'simulation'].includes(String(protocol))) problem = ['rtsp', 'rtmp', 'webrtc'].includes(String(protocol)) ? `${String(protocol).toUpperCase()} 需要流媒体网关或专用信令` : '仅支持文件、HLS、FLV 和明确的模拟画面'
    const simulation = protocol === 'simulation' ? row.simulation as MediaOptions['simulation'] : undefined
    if (protocol === 'simulation' && (!simulation || simulation.ref !== String(ref) || !simulation.label)) problem = '模拟画面必须关联明确的摄像头引用和标签'
    const auth: Partial<MediaAuth> = {}, rawAuth = fromCamera ? cameraPlaybackAuth(row.camera as CameraSource) : row[option.fields.auth]
    if (rawAuth !== null && rawAuth !== undefined) {
      if (typeof rawAuth !== 'object' || Array.isArray(rawAuth)) problem = '通道认证配置必须是对象'
      else {
        const config = rawAuth as Record<string, unknown>
        for (const field of ['authToken', 'username', 'password'] as const) {
          const value = config[field]
          if (value !== undefined) { if (typeof value !== 'string') problem = '认证字段必须是字符串'; else auth[field] = value }
        }
        if (config.authMode !== undefined) { if (!['none', 'bearer', 'basic', 'custom'].includes(String(config.authMode))) problem = '认证方式无效'; else auth.authMode = config.authMode as MediaAuth['authMode'] }
        if (config.withCredentials !== undefined) { if (typeof config.withCredentials !== 'boolean') problem = 'withCredentials 必须是布尔值'; else auth.withCredentials = config.withCredentials }
        if (config.customHeaders !== undefined) {
          if (!Array.isArray(config.customHeaders) || config.customHeaders.some((item: { key?: unknown; value?: unknown } | null) => !item || typeof item.key !== 'string' || typeof item.value !== 'string')) problem = '请求头必须包含 key 和 value 字符串'
          else auth.customHeaders = config.customHeaders
        }
      }
    }
    const poster = fromCamera ? (row.camera as CameraSource | undefined)?.poster : row[option.fields.poster]
    return { key, ref: ref as string | number, name: String(row[option.fields.name] ?? ref), row, problem,
      media: { ...option.playback, ...auth, url, protocol: protocol as MediaProtocol, simulation, poster: typeof poster === 'string' ? poster : '' }
    }
  })
}
export function cameraChannelRows(points: CameraSource[], fields: VideoFields): AnalysisRow[] {
  return points.map(point => ({
    [fields.channel]: point.ref, [fields.entity]: point.ref, [fields.name]: point.name,
    [fields.url]: point.url, [fields.protocol]: point.protocol,
    [fields.sceneEntity]: point.ref, [fields.sceneFeature]: point.featureRef,
    simulation: point.protocol === 'simulation' ? { preset: 'alumina', ref: point.ref, label: point.name, connection: point.connection, ...(point.updatedAt ? { updatedAt: point.updatedAt } : {}), ...(point.alarms ? { alarmCount: point.alarms.length } : {}) } : undefined,
    camera: point
  }))
}
export function resolveVideoSlots<T extends Pick<VideoChannel, 'key'>>(channels: readonly T[], references: readonly unknown[]) {
  const keys = references.map(entityKey).filter((key): key is string => key !== null)
  const assigned = new Set(keys)
  if (assigned.size !== keys.length) throw new Error('同一视频通道不能重复分配到多个画面')
  const remaining = channels.filter(item => !assigned.has(item.key))
  return Array.from({ length: 9 }, (_, index) => {
    const ref = references[index]
    if (ref === undefined) return remaining.shift() || null
    return channels.find(item => item.key === entityKey(ref)) || null
  })
}
export function videoSlotReference(saved: unknown, fallback: VideoChannel['ref'] | null): VideoChannel['ref'] | null {
  return entityKey(saved) !== null ? saved as VideoChannel['ref'] : fallback
}
export function assignVideoSlot(references: readonly (VideoChannel['ref'] | null)[], index: number, ref: VideoChannel['ref'] | null) {
  const key = entityKey(ref)
  const next = references.map(value => key !== null && entityKey(value) === key ? null : value)
  next[index] = ref
  return next
}
export function videoSample() {
  return { source: Array.from({ length: 9 }, (_, index) => ({ channel: `sample-video-${index + 1}`, entity: `sample-camera-${index + 1}`, name: `模拟画面 ${index + 1}`, url: '', protocol: 'simulation', simulation: { preset: 'generic', ref: 'sample-video-' + (index + 1), label: '模拟画面 ' + (index + 1) }, status: null })) }
}
