import { BadRequestException } from '@nestjs/common';
import * as path from 'node:path';
import { getW3DRuntimePaths } from '../../config/runtime-paths';
import type { Model } from '../entities/model.entity';

export function validModelFilename(filename: string) {
  if (
    !filename ||
    filename
      .split('/')
      .some(
        (part) =>
          !part || part === '.' || part === '..' || /[\\\u0000]/.test(part),
      )
  ) {
    throw new BadRequestException('模型文件路径无效');
  }
  return filename;
}

export function localModelFilePath(model: Model, filename: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(model.id)) {
    throw new BadRequestException('模型 ID 无效');
  }
  const paths = getW3DRuntimePaths();
  let root = path.resolve(paths.publicRoot, 'models', model.id);
  const storage = model.fileDetails?.storage;
  if (storage?.provider === 'local') {
    const version = model.fileDetails.reference?.version;
    const modelRoot = path.resolve(
      paths.runtimeRoot,
      'assets',
      'models',
      model.id,
    );
    root = path.resolve(paths.runtimeRoot, 'assets', storage.prefix);
    if (
      !version ||
      storage.prefix !== `models/${model.id}/${version}/` ||
      !root.startsWith(modelRoot + path.sep)
    ) {
      throw new BadRequestException('模型存储版本无效');
    }
  }
  const target = path.resolve(root, validModelFilename(filename));
  if (!target.startsWith(root + path.sep)) {
    throw new BadRequestException('模型文件路径无效');
  }
  return target;
}
