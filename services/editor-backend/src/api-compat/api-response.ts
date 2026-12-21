export interface CompatApiResponse<T = unknown> {
  code: number;
  success: boolean;
  message: string;
  data: T;
  timestamp: number;
  /**
   * 页面级写操作回传的新草稿版本。
   *
   * 项目草稿版本是所有页面写入的 CAS 令牌（`savePage` 的 `expectedRevision` 与
   * Agent 草稿的 `baseProjectRevision` 都取自它）。建页/删页/改页/复制页等结构变更
   * 同样会让它自增，因此这些接口必须把新版本一并回传，调用方才能在本地对齐令牌 ——
   * 否则调用方会拿着过期版本去做下一次比较并写入，白白吃 409。
   */
  draftRevision?: number;
}

export const ok = <T>(
  data: T,
  message = 'success',
  draftRevision?: number | null,
): CompatApiResponse<T> => {
  return {
    code: 200,
    success: true,
    message,
    data,
    timestamp: Date.now(),
    ...(typeof draftRevision === 'number' ? { draftRevision } : {}),
  };
};

export const bizError = (code: number, message: string, data: unknown = null): CompatApiResponse<unknown> => {
  return {
    code,
    success: false,
    message,
    data,
    timestamp: Date.now(),
  };
};
