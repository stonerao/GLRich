const MIB = 1024 * 1024;

function positiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
) {
  const parsed = value?.trim() ? Number(value) : fallback;
  if (!Number.isSafeInteger(parsed) || parsed <= 0)
    throw new Error(`${name} 必须是正整数`);
  return parsed;
}

export function getModelUploadLimits(env: NodeJS.ProcessEnv = process.env) {
  const maxFileSize =
    positiveInteger(env.MODEL_UPLOAD_MAX_MIB, 256, 'MODEL_UPLOAD_MAX_MIB') * MIB;
  if (!Number.isSafeInteger(maxFileSize))
    throw new Error('MODEL_UPLOAD_MAX_MIB 超出可支持范围');
  return {
    maxFileSize,
    maxThumbnailSize: 5 * MIB,
    maxConcurrentUploads: positiveInteger(
      env.MODEL_UPLOAD_CONCURRENCY,
      1,
      'MODEL_UPLOAD_CONCURRENCY',
    ),
  };
}

export function createModelMulterOptions() {
  const limits = getModelUploadLimits();
  return {
    limits: {
      fileSize: Math.max(limits.maxFileSize, limits.maxThumbnailSize),
      files: 2,
      fields: 8,
      fieldSize: 256 * 1024,
    },
  };
}
