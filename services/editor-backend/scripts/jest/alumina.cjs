const nativeRequire = process.getBuiltinModule('module').createRequire(__filename);
module.exports = nativeRequire('../../../../packages/industrial/dist/alumina/index.js');
