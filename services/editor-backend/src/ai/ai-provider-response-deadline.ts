export type DeadlineFetchResponse = {
  response: Response;
  consume<T>(reader: (response: Response) => Promise<T>): Promise<T>;
  waitFor<T>(operation: () => Promise<T>): Promise<T>;
  complete(): void;
  cancel(): void;
};

type FetchWithResponseDeadlineOptions = {
  url: string;
  init: RequestInit;
  timeoutMs: number;
  timeoutMessage: string;
};

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

/**
 * deadline 覆盖 fetch 建连、响应体读取和流式消费，调用方完成消费后必须结束它。
 */
export async function fetchWithResponseDeadline({
  url,
  init,
  timeoutMs,
  timeoutMessage,
}: FetchWithResponseDeadlineOptions): Promise<DeadlineFetchResponse> {
  init.signal?.throwIfAborted();
  const controller = new AbortController();
  const upstreamSignal = init.signal;
  const abortFromUpstream = (): void => controller.abort(upstreamSignal?.reason);
  let deadlineReached = false;
  let completed = false;
  const timeoutId = setTimeout(() => {
    deadlineReached = true;
    controller.abort();
  }, timeoutMs);

  const complete = (): void => {
    if (completed) return;
    completed = true;
    clearTimeout(timeoutId);
    upstreamSignal?.removeEventListener('abort', abortFromUpstream);
  };

  const mapDeadlineError = (error: unknown): unknown => {
    if (upstreamSignal?.aborted) return upstreamSignal.reason;
    if (deadlineReached || isAbortError(error)) {
      return new Error(timeoutMessage);
    }
    return error;
  };

  const waitFor = async <T>(operation: () => Promise<T>): Promise<T> => {
    try {
      return await operation();
    } catch (error) {
      throw mapDeadlineError(error);
    }
  };

  try {
    upstreamSignal?.addEventListener('abort', abortFromUpstream, { once: true });
    if (upstreamSignal?.aborted) abortFromUpstream();
    const response = await waitFor(() =>
      fetch(url, {
        ...init,
        signal: controller.signal,
      }),
    );

    return {
      response,
      waitFor,
      async consume<T>(reader: (current: Response) => Promise<T>): Promise<T> {
        try {
          return await waitFor(() => reader(response));
        } finally {
          complete();
        }
      },
      complete,
      cancel(): void {
        complete();
        controller.abort();
      },
    };
  } catch (error) {
    complete();
    throw error;
  }
}
