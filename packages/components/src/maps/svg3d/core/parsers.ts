// SVG 和 GeoJSON 解析器
import type { ParsedMapData, RegionData } from './types.js'
import { svgOptionalShapeLength } from './svgTransform.js'
import { expandSvgInstances, svgElementsById } from './svgInstances.js'
import { createSvgStyles } from './svgStyles.js'
import { readSvgShapes } from './svgShape.js'
import { readSvgClips } from './svgPathClips.js'

function isOuterBorder(node: Element, root: Element): boolean {
  for (let current: Element | null = node; current && current !== root; current = current.parentElement) {
    if (current.getAttribute('id') === 'OuterBorder') return true
  }
  return false
}

export class SvgParser {
  parse(svgString: string): ParsedMapData | null {
    const doc = new DOMParser().parseFromString(svgString, 'image/svg+xml')
    const parseError = doc.querySelector('parsererror')
    if (parseError) {
      console.error('[SvgParser] XML 解析错误:', parseError.textContent)
      return null
    }
    const svg = doc.querySelector('svg')
    if (!svg) {
      console.error('[SvgParser] 未找到 svg 元素')
      return null
    }

    const styles = createSvgStyles(svg), elements = svgElementsById(svg)
    expandSvgInstances(svg, styles, elements)
    const legacy = readSvgShapes(svg), styled = readSvgShapes(svg, styles)
    const styledByNode = new Map(styled.map(shape => [shape.node, shape]))
    const legacyNodes = new Set(legacy.map(shape => shape.node))
    // 原区域编号保留。被隐藏的区域占空位，新显示的区域排在已有区域之后。
    const shapes = [...legacy.map(shape => styledByNode.get(shape.node) || { ...shape, path: '' }), ...styled.filter(shape => !legacyNodes.has(shape.node))]
    const clips = readSvgClips(styled, elements, styles)
    const borders: RegionData[] = [], areas: RegionData[] = []
    for (const shape of shapes) {
      const isBorder = isOuterBorder(shape.node, svg)
      const pathClips = clips.get(shape.node)
      const region = {
        path: shape.path, pathTrans: shape.transform.translation, pathTransform: shape.transform.linear,
        viewportClips: shape.transform.viewportClips, fillRule: shape.fillRule, isBorder,
        ...(pathClips ? { pathClips } : {})
      }
      if (isBorder) borders.push({ _id: '_path_b_' + borders.length, name: '', ...region })
      else areas.push({ _id: '_path_' + areas.length, featureId: shape.node.getAttribute('id') ?? undefined, properties: { ...(shape.node as SVGElement).dataset }, name: shape.node.getAttribute('data-name') || shape.node.getAttribute('name') || shape.node.getAttribute('id') || '', height: 1, ...region })
    }
    const viewBox = svg.viewBox.baseVal
    return {
      series: [...borders, ...areas],
      _hasBorder: borders.length > 0,
      _width: viewBox.width || (svgOptionalShapeLength(svg, 'width', 'x', styles) ?? 100),
      _height: viewBox.height || (svgOptionalShapeLength(svg, 'height', 'y', styles) ?? 100),
      _minX: viewBox.x || 0, _minY: viewBox.y || 0
    }
  }
}

/**
 * GeoJSON 解析器 - 将 GeoJSON 解析为地图数据
 */
export class GeoJsonParser {
  private coordinateRange: number[] = [Infinity, -Infinity, -Infinity, Infinity]
  private simplifyTolerance: number = 0

  /**
   * @param simplifyTolerance 简化容差，0 表示不简化，建议值 0.01-0.05
   */
  parse(geojson: any, simplifyTolerance: number = 0.02): ParsedMapData {
    this.coordinateRange = [Infinity, -Infinity, -Infinity, Infinity]
    this.simplifyTolerance = simplifyTolerance
    const series = this.getFeatures(geojson)
    const width = this.coordinateRange[2] - this.coordinateRange[0]
    const height = this.coordinateRange[1] - this.coordinateRange[3]

    return {
      series,
      _hasBorder: series.some(region => region.isBorder),
      _width: width,
      _height: height,
      geojson: true,
      coordinateRange: this.coordinateRange
    }
  }

  private getFeatures(data: any, series: RegionData[] = []): RegionData[] {
    if (data.type === 'FeatureCollection') {
      (data.features || []).forEach((feature: any) => this.getFeatures(feature, series))
    } else if (data.type === 'Feature') {
      const geometry = data.geometry
      const properties = data.properties || {}
      if (geometry && geometry.coordinates) {
        this.updateCoordinateRange(geometry.coordinates)

        // 简化坐标
        let coordinates = geometry.coordinates
        if (this.simplifyTolerance > 0) {
          coordinates = this.simplifyCoordinates(coordinates, geometry.type)
        }

        series.push({
          _id: '_path_' + series.length,
          featureId: data.id,
          value: typeof properties.value === 'number' ? properties.value : undefined,
          coordinates,
          _type: geometry.type,
          isBorder: properties.type === 'OuterBorder',
          name: properties.name || '',
          properties,
          height: 1
        })
      }
    }
    return series
  }

  private updateCoordinateRange(coordinates: any[]) {
    const flatten = (arr: any[]): void => {
      arr.forEach((item) => {
        if (Array.isArray(item) && Array.isArray(item[0])) {
          flatten(item)
        } else if (Array.isArray(item) && item.length >= 2) {
          const [x, y] = item
          if (typeof x === 'number' && typeof y === 'number') {
            if (x < this.coordinateRange[0]) this.coordinateRange[0] = x
            if (y > this.coordinateRange[1]) this.coordinateRange[1] = y
            if (x > this.coordinateRange[2]) this.coordinateRange[2] = x
            if (y < this.coordinateRange[3]) this.coordinateRange[3] = y
          }
        }
      })
    }
    flatten(coordinates)
  }

  /**
   * 简化坐标 - Douglas-Peucker 算法
   */
  private simplifyCoordinates(coordinates: any[], type: string): any[] {
    if (type === 'Polygon') {
      return this.simplifyPolygon(coordinates)
    } else if (type === 'MultiPolygon') {
      return coordinates.map(polygon => this.simplifyPolygon(polygon))
    }
    return coordinates
  }

  private simplifyPolygon(rings: number[][][]): number[][][] {
    return rings.map(ring => this.simplifyRing(ring))
  }

  private simplifyRing(points: number[][]): number[][] {
    if (points.length <= 4) return points

    const simplified = this.douglasPeucker(points, this.simplifyTolerance)

    // 确保闭合
    if (simplified.length > 2) {
      const first = simplified[0]
      const last = simplified[simplified.length - 1]
      if (first[0] !== last[0] || first[1] !== last[1]) {
        simplified.push([...first])
      }
    }

    return simplified
  }

  private douglasPeucker(points: number[][], tolerance: number): number[][] {
    if (points.length <= 2) return points

    let maxDist = 0
    let maxIndex = 0
    const start = points[0]
    const end = points[points.length - 1]

    for (let i = 1; i < points.length - 1; i++) {
      const dist = this.perpendicularDistance(points[i], start, end)
      if (dist > maxDist) {
        maxDist = dist
        maxIndex = i
      }
    }

    if (maxDist > tolerance) {
      const left = this.douglasPeucker(points.slice(0, maxIndex + 1), tolerance)
      const right = this.douglasPeucker(points.slice(maxIndex), tolerance)
      return left.slice(0, -1).concat(right)
    }

    return [start, end]
  }

  private perpendicularDistance(point: number[], lineStart: number[], lineEnd: number[]): number {
    const dx = lineEnd[0] - lineStart[0]
    const dy = lineEnd[1] - lineStart[1]

    if (dx === 0 && dy === 0) {
      return Math.sqrt(Math.pow(point[0] - lineStart[0], 2) + Math.pow(point[1] - lineStart[1], 2))
    }

    const t = ((point[0] - lineStart[0]) * dx + (point[1] - lineStart[1]) * dy) / (dx * dx + dy * dy)
    const nearestX = lineStart[0] + t * dx
    const nearestY = lineStart[1] + t * dy

    return Math.sqrt(Math.pow(point[0] - nearestX, 2) + Math.pow(point[1] - nearestY, 2))
  }
}

/**
 * 解析 SVG 或 GeoJSON 内容
 * @param simplifyTolerance 简化容差，0 表示不简化，建议值 0.01-0.05，默认 0.05
 */
export function parseMapContent(content: string, simplifyTolerance: number = 0.05): ParsedMapData | null {
  // 检测是否是 GeoJSON
  if (content.trim().startsWith('{')) {
    try {
      const geojson = JSON.parse(content)
      if (geojson.type === 'FeatureCollection' || geojson.type === 'Feature') {
        const parser = new GeoJsonParser()
        return parser.parse(geojson, simplifyTolerance)
      }
    } catch (e) {
      // 不是有效 JSON，尝试作为 SVG 解析
    }
  }

  // 作为 SVG 解析
  const parser = new SvgParser()
  return parser.parse(content)
}
