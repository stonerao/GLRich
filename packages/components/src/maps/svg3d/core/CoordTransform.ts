// 坐标转换模块 - 经纬度与平面坐标转换
import * as THREE from 'three'

export interface CoordPoint {
  x: number
  y: number
}

/**
 * 坐标转换器
 * 支持经纬度与平面坐标的相互转换
 */
export class CoordTransform {
  private isMercator: boolean = true
  private transformMatrix: THREE.Matrix3 | null = null
  private inverseMatrix: THREE.Matrix3 | null = null

  /**
   * 设置坐标转换参考点
   * @param xyArr 平面坐标组 [[x, y], [x, y], ...]
   * @param jwArr 经纬度坐标组 [[lng, lat], [lng, lat], ...]
   * @param isMercator 是否使用墨卡托投影
   */
  setCoordTrans(xyArr: number[][], jwArr: number[][], isMercator: boolean = true): void {
    if (xyArr.length < 3 || xyArr.length !== jwArr.length || [...xyArr, ...jwArr].some(point => !Array.isArray(point) || point.length !== 2 || !point.every(value => typeof value === 'number' && Number.isFinite(value)))) throw new Error('坐标标定需要至少三组完整且对应的参考点')
    if (isMercator && jwArr.some(point => point[1] <= -90 || point[1] >= 90)) throw new Error('墨卡托标定纬度必须在南北极之间')

    const matrix = this.calculateTransformMatrix(xyArr, jwArr, isMercator)
    this.transformMatrix = matrix
    this.inverseMatrix = matrix.clone().invert()
    this.isMercator = isMercator
  }

  /**
   * 计算仿射变换矩阵
   */
  private calculateTransformMatrix(xyArr: number[][], jwArr: number[][], mercator: boolean): THREE.Matrix3 {
    // 使用前3个点计算仿射变换
    const xy = xyArr.slice(0, 3)
    const jw = jwArr.slice(0, 3).map(coord =>
      mercator ? this.toMercator(coord[0], coord[1]) : coord
    )

    // 构建方程组求解仿射变换参数
    // [x']   [a b c] [x]
    // [y'] = [d e f] [y]
    // [1 ]   [0 0 1] [1]

    const A = [
      [jw[0][0], jw[0][1], 1, 0, 0, 0],
      [0, 0, 0, jw[0][0], jw[0][1], 1],
      [jw[1][0], jw[1][1], 1, 0, 0, 0],
      [0, 0, 0, jw[1][0], jw[1][1], 1],
      [jw[2][0], jw[2][1], 1, 0, 0, 0],
      [0, 0, 0, jw[2][0], jw[2][1], 1]
    ]

    const B = [xy[0][0], xy[0][1], xy[1][0], xy[1][1], xy[2][0], xy[2][1]]

    // 高斯消元求解
    const params = this.solveLinearSystem(A, B)
    if (!params) throw new Error('前三组标定参考点不能重合或共线')
    const matrix = new THREE.Matrix3().set(params[0], params[1], params[2], params[3], params[4], params[5], 0, 0, 1)
    if (!Number.isFinite(matrix.determinant()) || matrix.determinant() === 0) throw new Error('平面标定参考点不能重合或共线')
    return matrix
  }

  /**
   * 高斯消元法求解线性方程组
   */
  private solveLinearSystem(A: number[][], B: number[]): number[] | null {
    const n = B.length
    const augmented = A.map((row, i) => [...row, B[i]])

    // 前向消元
    for (let i = 0; i < n; i++) {
      // 找主元
      let maxRow = i
      for (let k = i + 1; k < n; k++) {
        if (Math.abs(augmented[k][i]) > Math.abs(augmented[maxRow][i])) {
          maxRow = k
        }
      }
      [augmented[i], augmented[maxRow]] = [augmented[maxRow], augmented[i]]

      if (Math.abs(augmented[i][i]) < 1e-10) return null

      // 消元
      for (let k = i + 1; k < n; k++) {
        const factor = augmented[k][i] / augmented[i][i]
        for (let j = i; j <= n; j++) {
          augmented[k][j] -= factor * augmented[i][j]
        }
      }
    }

    // 回代
    const result = new Array(n).fill(0)
    for (let i = n - 1; i >= 0; i--) {
      result[i] = augmented[i][n]
      for (let j = i + 1; j < n; j++) {
        result[i] -= augmented[i][j] * result[j]
      }
      result[i] /= augmented[i][i]
    }

    return result
  }

  /**
   * 经纬度转墨卡托投影
   */
  private toMercator(lng: number, lat: number): [number, number] {
    const x = lng * 20037508.34 / 180
    let y = Math.log(Math.tan((90 + lat) * Math.PI / 360)) / (Math.PI / 180)
    y = y * 20037508.34 / 180
    return [x, y]
  }

  /**
   * 墨卡托投影转经纬度
   */
  private fromMercator(x: number, y: number): [number, number] {
    const lng = x * 180 / 20037508.34
    let lat = y * 180 / 20037508.34
    lat = 180 / Math.PI * (2 * Math.atan(Math.exp(lat * Math.PI / 180)) - Math.PI / 2)
    return [lng, lat]
  }

  /**
   * 经纬度转平面坐标
   */
  lngLatToXY(lng: number, lat: number): CoordPoint | null {
    if (!this.transformMatrix) return null

    const coord = this.isMercator ? this.toMercator(lng, lat) : [lng, lat]
    const vec = new THREE.Vector3(coord[0], coord[1], 1)
    vec.applyMatrix3(this.transformMatrix)

    return { x: vec.x, y: vec.y }
  }

  /**
   * 平面坐标转经纬度
   */
  xyToLngLat(x: number, y: number): [number, number] | null {
    if (!this.inverseMatrix) return null

    const vec = new THREE.Vector3(x, y, 1)
    vec.applyMatrix3(this.inverseMatrix)

    if (this.isMercator) {
      return this.fromMercator(vec.x, vec.y)
    }
    return [vec.x, vec.y]
  }

  /**
   * 平面坐标转 3D 坐标
   */
  xyTo3D(x: number, y: number, z: number = 0): THREE.Vector3 {
    return new THREE.Vector3(x, z, -y)
  }

  /**
   * 经纬度转 3D 坐标
   */
  lngLatTo3D(lng: number, lat: number, z: number = 0): THREE.Vector3 | null {
    const xy = this.lngLatToXY(lng, lat)
    if (!xy) return null
    return this.xyTo3D(xy.x, xy.y, z)
  }

  /**
   * 检查是否已设置坐标转换
   */
  isReady(): boolean {
    return this.transformMatrix !== null
  }
}
