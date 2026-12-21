/**
 * Provider 错误分类（纯函数，可脱库单测）。
 *
 * 从 `agent-provider-gateway.service.ts` 的私有 `classifyError` 抽出来，
 * 原因有两个：
 * 1. 原先它不可测 —— 80 行启发式规则混在服务里，没有任何测试；
 * 2. 缺一个关键类别：**网关容量**。
 *
 * 为什么「容量」必须单列（实测依据）：
 * 中转站在验证过程中出现过**连续 30 秒以上**的 502/503 风暴。原实现把
 * 502/503/504 与 500 一起归为 `SERVER_ERROR`，退避上限只有 2 秒、最多 3 次，
 * 总窗口约 6 秒 —— **结构上穿不过这种风暴**，请求会必然失败。
 *
 * 容量类与普通服务端错误的区别在于**恢复时间尺度**：前者是上游整体不可用，
 * 需要几十秒级退避；后者通常是单次失误，秒级退避即可。
 */

export type ProviderErrorClass =
  /** 网关/上游容量不足（502/503/504）。退避几十秒级，且**不消耗轮次预算**。 */
  | 'capacity'
  /** 限流（429）。退避重试。 */
  | 'rate-limited'
  /** 真服务端错误（其它 5xx）。 */
  | 'server-error'
  /** 超时。 */
  | 'timeout'
  /** 网络层故障。 */
  | 'network'
  /** provider 输出结构非法。重试无用，不重试。 */
  | 'invalid-output'
  /** 未配置 API Key 等。不重试。 */
  | 'not-configured'
  /** 4xx 客户端错误（请求本身有问题）。不重试。 */
  | 'rejected'
  | 'unknown';

export interface ClassifiedProviderError {
  klass: ProviderErrorClass;
  retryable: boolean;
  /**
   * 是否消耗轮次预算。
   *
   * `capacity` 为 false：上游不可用不是 Agent 决策失败，不该占掉用户
   * 那三轮的额度，否则一次网关抖动就把任务判死。
   */
  consumesBudget: boolean;
  message: string;
  status?: number;
  code?: string;
}

const TIMEOUT_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ESOCKETTIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
]);

const NETWORK_ERROR_CODES = new Set([
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EAI_AGAIN',
  'ENETDOWN',
  'ENETUNREACH',
  'ENOTFOUND',
  'EPIPE',
  'UND_ERR_SOCKET',
]);

/** 502/503/504 视为容量类；500 与其它 5xx 仍是普通服务端错误。 */
const CAPACITY_STATUSES = new Set([502, 503, 504]);

export function classifyProviderError(error: unknown): ClassifiedProviderError {
  const message = errorMessage(error);
  const status = errorStatus(error);
  const code = errorCode(error);
  // 不能只从 `instanceof Error` 取 name：抛上来的也可能是普通对象，
  // 而 AbortError / TimeoutError 这两个名字本身就是分类依据。
  const name = errorName(error);

  if (/未配置|not configured|missing api key|api key.*required/i.test(message)) {
    return notRetryable('not-configured', message, status, code);
  }

  if (/AI_OUTPUT_INVALID/i.test(message)) {
    return notRetryable('invalid-output', message, status, code);
  }

  if (status === 429) {
    return retryable('rate-limited', message, status, code);
  }

  if (status !== undefined && CAPACITY_STATUSES.has(status)) {
    return retryable('capacity', message, status, code);
  }

  if (
    status === 408 ||
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    TIMEOUT_ERROR_CODES.has(code) ||
    /\btimeout\b|timed out|请求超时|超时/i.test(message)
  ) {
    return retryable('timeout', message, status, code);
  }

  if (status !== undefined && status >= 500 && status <= 599) {
    return retryable('server-error', message, status, code);
  }

  if (
    NETWORK_ERROR_CODES.has(code) ||
    /fetch failed|network error|socket hang up|connection reset|连接失败|网络错误/i.test(message)
  ) {
    return retryable('network', message, status, code);
  }

  // 无状态码但带有明确的网关不可用描述（部分中转站只在 body 里给这个）。
  // 注意：这段必须放在 network 之前之外的独立位置，且不能把
  // "Service temporarily unavailable" 混进 network 正则 —— 它是容量信号。
  if (/temporarily unavailable|bad gateway|gateway timeout|服务暂时不可用/i.test(message)) {
    return retryable('capacity', message, status, code);
  }

  if (status !== undefined && status >= 400 && status <= 499) {
    return notRetryable('rejected', message, status, code);
  }

  return notRetryable('unknown', message, status, code);
}

function retryable(
  klass: ProviderErrorClass,
  message: string,
  status: number | undefined,
  code: string,
): ClassifiedProviderError {
  return {
    klass,
    message,
    retryable: true,
    // 只有容量类不消耗预算：上游不可用不是 Agent 的决策失败。
    consumesBudget: klass !== 'capacity',
    status,
    code: code || undefined,
  };
}

function notRetryable(
  klass: ProviderErrorClass,
  message: string,
  status: number | undefined,
  code: string,
): ClassifiedProviderError {
  return {
    klass,
    message,
    retryable: false,
    consumesBudget: false,
    status,
    code: code || undefined,
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '');
  }
  return String(error ?? '');
}

function errorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const candidates = [
    (error as { status?: unknown }).status,
    (error as { statusCode?: unknown }).statusCode,
    (error as { response?: { status?: unknown } }).response?.status,
    (error as { http_code?: unknown }).http_code,
  ];
  for (const candidate of candidates) {
    const parsed = typeof candidate === 'string' ? Number(candidate) : candidate;
    if (typeof parsed === 'number' && Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function errorName(error: unknown): string {
  if (error instanceof Error) return error.name;
  if (error && typeof error === 'object') {
    const name = (error as { name?: unknown }).name;
    if (typeof name === 'string') return name;
  }
  return '';
}

function errorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : '';
}
