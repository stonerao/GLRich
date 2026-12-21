/**
 * 地理坐标转换器 - 将经纬度转换为地图本地坐标
 *
 * 坐标系说明：
 * - GeoJSON 经纬度：lng (经度，东西方向), lat (纬度，南北方向)
 * - 地图本地坐标：x (东西方向), y (南北方向)
 * - Three.js 世界坐标（旋转后）：x (东西), y (高度), z (南北)
 */

export interface GeoCoordParams {
  // 地图边界 [minLng, maxLat, maxLng, minLat]
  coordinateRange: number[]
  // 缩放比例
  geoJsonScale: number
  // 地图尺寸（缩放后）
  mapWidth: number
  mapHeight: number
  // 地图厚度
  mapDepth: number
}

export class GeoCoordConverter {
  private params: GeoCoordParams | null = null

  /**
   * 设置参数
   */
  setParams(params: GeoCoordParams): void {
    this.params = params

  }

  /**
   * 检查是否已初始化
   */
  isReady(): boolean {
    return this.params !== null && this.params.coordinateRange.length === 4
  }

  /**
   * 经纬度转换为地图本地坐标
   *
   * 转换逻辑（与 shapeParser.ts 完全一致）：
   * 1. GeoJSON 中的坐标公式：x = (maxLng - lng) * scale, y = (maxLat - lat) * scale
   * 2. 这会产生一个左右镜像的效果（经度越大，x 越小）
   * 3. 然后通过 innerGroup.position 居中
   *
   * @param lng 经度
   * @param lat 纬度
   * @returns 地图本地坐标 {x, y}，如果参数无效返回 null
   */
  lngLatToLocal(lng: number, lat: number): { x: number; y: number } | null {
    if (!this.params) return null

    const { coordinateRange, geoJsonScale, mapWidth, mapHeight } = this.params
    const [minLng, maxLat, maxLng, minLat] = coordinateRange

    // 验证经纬度范围
    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) {
      console.warn('[GeoCoordConverter] 经纬度超出地图范围:', { lng, lat, coordinateRange })
    }

    // 与 shapeParser.ts 中 parseGeoJsonCoordinates 完全一致的公式：
    // const x = (-points[i].x + coordinateRange[2]) * scale  即 (maxLng - lng) * scale
    // const y = (-points[i].y + coordinateRange[1]) * scale  即 (maxLat - lat) * scale
    const rawX = (maxLng - lng) * geoJsonScale
    const rawY = (maxLat - lat) * geoJsonScale

    // 居中处理（与 MapBuilder 中 innerGroup.position 一致）
    const x = rawX - mapWidth / 2
    const y = rawY - mapHeight / 2

    return { x, y }
  }

  /**
   * 获取地图厚度
   */
  getMapDepth(): number {
    return this.params?.mapDepth ?? 3
  }

  /**
   * 获取基础高度（点应该放置的 Z 坐标）
   */
  getBaseHeight(): number {
    return this.getMapDepth() + 0.5
  }
}

// 单例实例
export const geoCoordConverter = new GeoCoordConverter()
