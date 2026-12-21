/**
 * 几何体模块 - 重新导出拆分后的模块
 *
 * 为保持向后兼容，从新的子模块重新导出所有内容
 */

// Shape 解析
export {
  clearShapeCache,
  getCachedPoints,
  getAllCachedBorderPoints,
  parseSvgPath,
  parseGeoJsonCoordinates,
  calculateGeoJsonCenter
} from './geometry/shapeParser.js'

// 材质工厂
export {
  parseColorString,
  createRegionMaterials,
  createShadowMaterial,
  clearMaterialCache,
  clearShadowMaterialCache
} from './geometry/materialFactory.js'

// Mesh 工厂
export {
  createRegionMesh,
  createShadowLayer
} from './geometry/meshFactory.js'
