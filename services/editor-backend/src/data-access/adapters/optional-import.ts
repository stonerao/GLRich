const dynamicImport = new Function(
  'specifier',
  'return import(specifier)',
) as (specifier: string) => Promise<any>;

export async function importOptionalDriver(packageName: string, installHint: string) {
  try {
    return await dynamicImport(packageName);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`缺少数据库驱动 ${packageName}，请先安装依赖：${installHint}。原始错误：${message}`);
  }
}
