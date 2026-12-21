/**
 * Geometry 模块导出
 */

// Shape 解析
export {
  clearShapeCache,
  getCachedPoints,
  getCachedShapes,
  getAllCachedBorderPoints,
  parseSvgPath,
  parseGeoJsonCoordinates,
  calculateGeoJsonCenter
} from './shapeParser.js'

// 材质工厂
export {
  parseColorString,
  createRegionMaterials,
  createShadowMaterial,
  clearMaterialCache,
  clearShadowMaterialCache,
  type RegionMaterials
} from './materialFactory.js'

// Mesh 工厂
export {
  createRegionMesh,
  createShadowLayer
} from './meshFactory.js'
