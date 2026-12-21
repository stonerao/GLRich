import Hls from 'hls.js'
import flvjs from 'flv.js'
import { mediaHeaders, type MediaOptions, type MediaSimulation, type MediaState } from './types'
import { createSimulationPlayback } from './simulation'

export function createMediaPlayback(video: HTMLVideoElement, changed: (state: MediaState) => void, canvas?: HTMLCanvasElement, getRefreshSource?: () => ((signal: AbortSignal) => Promise<string>) | undefined) {
  let options: MediaOptions | null = null
  let hls: Hls | null = null
  let flv: ReturnType<typeof flvjs.createPlayer> | null = null
  let simulation: ReturnType<typeof createSimulationPlayback> | null = null
  let revision = 0
  let disposed = false
  let attempt = 0
  let wantsPlay = false
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let connectTimer: ReturnType<typeof setTimeout> | undefined
  let refreshController: AbortController | undefined
  let listeners: Array<() => void> = []
  function report(next: MediaState['status'], message: string) {
    if (!disposed) changed({ status: next, message, attempt })
  }
  function clearWait() { clearTimeout(connectTimer); connectTimer = undefined }
  function disconnect() {
    revision++
    clearWait()
    refreshController?.abort(); refreshController = undefined
    for (const off of listeners) off()
    listeners = []
    hls?.destroy(); hls = null
    simulation?.dispose(); simulation = null
    if (flv) { flv.unload(); flv.detachMediaElement(); flv.destroy(); flv = null }
    video.pause(); video.removeAttribute('src'); video.load()
  }
  function stop() {
    clearTimeout(retryTimer)
    options = null
    disconnect()
    report('idle', '已释放视频连接')
  }
  async function play() {
    if (!options || disposed) return
    wantsPlay = true
    if (simulation) { simulation.play(); return }
    const run = revision
    try { await video.play() }
    catch (error) {
      if (run !== revision || disposed) return
      if ((error as DOMException).name === 'NotAllowedError') { wantsPlay = false; clearWait(); report('blocked', '浏览器阻止自动播放，请点击播放') }
    }
  }
  async function connect(renew = false) {
    if (!options || disposed) return
    disconnect()
    const run = revision
    let current = options
    const valid = () => run === revision && !disposed
    const fail = (message: string, retryable = true) => {
      if (!valid()) return
      disconnect()
      if (retryable && current.autoReconnect && (current.reconnectMaxCount < 0 || attempt < current.reconnectMaxCount)) {
        attempt++
        report('retrying', `${message}，准备第 ${attempt} 次重连`)
        retryTimer = setTimeout(() => { void connect(true) }, Math.max(500, current.reconnectInterval))
      } else report('error', message)
    }
    const timeout = () => {
      if (connectTimer !== undefined) return
      connectTimer = setTimeout(() => fail('视频连接超时'), Math.max(1000, current.connectTimeout))
    }
    const refresh = renew && current.protocol !== 'simulation' ? getRefreshSource?.() : undefined
    if (refresh) {
      const controller = new AbortController(); refreshController = controller
      report('connecting', '正在更新视频授权…')
      timeout()
      try {
        const url = await refresh(controller.signal)
        if (!valid() || !options) return
        current = { ...options, url }; options = current
      } catch (reason) {
        if (valid()) fail(reason instanceof Error ? `视频资源授权失败：${reason.message}` : '视频资源授权失败')
        return
      } finally {
        if (refreshController === controller) { refreshController = undefined; clearWait() }
      }
    }
    if (!valid()) return
    const on = (event: string, handler: () => void) => {
      const guarded = () => { if (valid()) handler() }
      video.addEventListener(event, guarded)
      listeners.push(() => video.removeEventListener(event, guarded))
    }
    if (current.protocol === 'simulation') {
      if (!current.simulation?.ref) { report('missing', '请选择模拟通道'); return }
      if (!canvas) { report('error', '缺少模拟画布'); return }
      try {
        simulation = createSimulationPlayback(canvas, current.simulation, report)
        if (wantsPlay) simulation.play(); else simulation.pause()
      } catch { report('error', '模拟画面初始化失败') }
      return
    }
    if (!current.url.trim()) { report('missing', '请配置视频地址'); return }
    let url: URL
    try { url = new URL(current.url, window.location.href) }
    catch { report('error', '视频地址无效'); return }
    if (!['http:', 'https:', 'blob:', 'data:'].includes(url.protocol) && !(current.protocol === 'flv' && ['ws:', 'wss:'].includes(url.protocol))) { report('error', '此地址协议不能直接在浏览器播放，请提供可播放的媒体地址'); return }
    video.crossOrigin = current.withCredentials ? 'use-credentials' : 'anonymous'
    video.muted = current.muted; video.loop = current.loop
    report('connecting', '正在连接视频…')
    on('playing', () => { clearWait(); attempt = 0; report('playing', '播放中') })
    on('play', () => { wantsPlay = true })
    on('pause', () => { wantsPlay = false; if (video.readyState > 0) { clearWait(); report('paused', '已暂停') } })
    on('ended', () => { wantsPlay = false; clearWait(); report('ended', '播放结束') })
    on('waiting', () => { report('connecting', '视频缓冲中…'); timeout() })
    on('stalled', () => { if (!video.paused) { report('connecting', '正在等待视频数据…'); timeout() } })
    on('canplay', () => {
      clearWait()
      if (wantsPlay) void play()
      else if (video.paused) { attempt = 0; report('paused', '待播放') }
    })
    on('error', () => {
      const code = video.error?.code
      // 原生视频把临时 HTTP 失败和不支持的格式都报告为 4，按配置的重连次数处理。
      fail(code === 3 ? '视频解码失败' : code === 4 ? '视频格式不受支持或资源不可用' : '视频加载失败', code === 2 || code === 4)
    })
    timeout()
    try {
      const headers = mediaHeaders(current)
      if (current.protocol === 'hls' && Hls.isSupported()) {
        const loadPolicy = { default: { maxTimeToFirstByteMs: current.connectTimeout, maxLoadTimeMs: current.connectTimeout, timeoutRetry: null, errorRetry: null } }
        hls = new Hls({ enableWorker: true, lowLatencyMode: current.live,
          manifestLoadPolicy: loadPolicy, playlistLoadPolicy: loadPolicy, fragLoadPolicy: loadPolicy, keyLoadPolicy: loadPolicy,
          xhrSetup: xhr => { xhr.withCredentials = current.withCredentials; for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value) }
        })
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            const denied = data.response?.code === 401 || data.response?.code === 403
            fail(denied ? '视频认证失败或无访问权限' : 'HLS 流加载失败', denied ? Boolean(getRefreshSource?.()) : data.type === Hls.ErrorTypes.NETWORK_ERROR)
          }
        })
        hls.attachMedia(video); hls.loadSource(current.url)
      } else if (current.protocol === 'flv') {
        if (['ws:', 'wss:'].includes(url.protocol) && Object.keys(headers).length) { fail('WebSocket 视频不能附加请求头，请使用签名地址或服务端代理', false); return }
        if (!flvjs.isSupported()) { fail('当前浏览器不支持 FLV 播放', false); return }
        flv = flvjs.createPlayer({ type: 'flv', url: current.url, isLive: current.live, cors: true, withCredentials: current.withCredentials }, {
          // flv.js 1.6 内嵌的 webpack worker 在当前 Vite 产物中启动失败，使用库的主线程解复用路径。
          enableWorker: false, lazyLoad: false, autoCleanupSourceBuffer: true, stashInitialSize: current.live ? 128 : undefined, headers
        })
        flv.on(flvjs.Events.ERROR, (type: string, _detail: string, info: { code?: number }) => {
          const denied = info?.code === 401 || info?.code === 403
          fail(denied ? '视频认证失败或无访问权限' : 'FLV 流加载失败', denied ? Boolean(getRefreshSource?.()) : type === flvjs.ErrorTypes.NETWORK_ERROR)
        })
        flv.attachMediaElement(video); flv.load()
      } else {
        if (current.protocol === 'hls' && !video.canPlayType('application/vnd.apple.mpegurl')) { fail('当前浏览器不支持 HLS 播放', false); return }
        if (Object.keys(headers).length) { fail('原生视频不能添加请求头，请使用签名地址或服务端代理', false); return }
        video.src = current.url; video.load()
      }
      if (wantsPlay) void play()
    } catch { fail('播放器初始化失败', false) }
  }
  return {
    load(next: MediaOptions, renew = false) { clearTimeout(retryTimer); options = next; wantsPlay = next.autoplay; attempt = 0; void connect(renew) },
    play,
    updatePresentation(next: Pick<MediaOptions, 'muted' | 'loop'>) { if (options) options = { ...options, ...next }; video.muted = next.muted; video.loop = next.loop },
    pause() { wantsPlay = false; if (simulation) simulation.pause(); else video.pause() },
    updateSimulation(next?: MediaSimulation) {
      if (options?.protocol !== 'simulation' || !next || options.simulation?.ref !== next.ref || (options.simulation?.preset ?? 'generic') !== (next.preset ?? 'generic')) return
      options = { ...options, simulation: { ...next } }
      simulation?.update(next)
    },
    retry() { if (options) { clearTimeout(retryTimer); attempt = 0; void connect(true) } },
    stop,
    dispose() { disposed = true; stop() }
  }
}
