// Node 24 原生加载 ESM 纯规则包；仅用于 Jest 的精确包入口映射。
const nativeRequire = process.getBuiltinModule('module').createRequire(__filename);
module.exports = nativeRequire('../../../../packages/industrial/dist/index.js');
