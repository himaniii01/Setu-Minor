export interface GatewayCallOptions<T> {
  traceId: string;
  environment: 'MOCK' | 'SANDBOX' | 'OFFICIAL';
  timeoutMs?: number;
  retryCount?: number;
  backoffMs?: number;
  operation: (attempt: number, signal: AbortSignal) => Promise<T>;
}

export interface GatewayCallResult<T> {
  success: boolean;
  attempts: number;
  latencyMs: number;
  environment: 'MOCK' | 'SANDBOX' | 'OFFICIAL';
  traceId: string;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Executes an external connector call with timeout enforcement and exponential backoff retries.
 * Never retries non-transient client errors (status 400-499 except 429).
 */
export const executeWithResilience = async <T>(
  options: GatewayCallOptions<T>
): Promise<GatewayCallResult<T>> => {
  const {
    traceId,
    environment,
    timeoutMs = 5000,
    retryCount = 2,
    backoffMs = 150,
    operation
  } = options;

  const start = Date.now();
  let lastError: any = null;

  for (let attempt = 1; attempt <= retryCount + 1; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const data = await Promise.race([
        operation(attempt, controller.signal),
        new Promise<never>((_resolve, reject) => {
          controller.signal.addEventListener('abort', () => {
            const err: any = new Error(`Connector timed out after ${timeoutMs}ms`);
            err.code = 'GATEWAY_TIMEOUT';
            reject(err);
          });
        })
      ]);

      clearTimeout(timer);
      return {
        success: true,
        attempts: attempt,
        latencyMs: Date.now() - start,
        environment,
        traceId,
        data
      };
    } catch (err: any) {
      clearTimeout(timer);
      lastError = err;

      const status = err?.status || err?.response?.status;
      const isNonRetryableClientError = status >= 400 && status < 500 && status !== 429;
      if (isNonRetryableClientError || attempt > retryCount) {
        break;
      }

      await delay(backoffMs * Math.pow(2, attempt - 1));
    }
  }

  return {
    success: false,
    attempts: Math.min(retryCount + 1, Math.max(1, retryCount + 1)),
    latencyMs: Date.now() - start,
    environment,
    traceId,
    error: {
      code: lastError?.code || 'GATEWAY_CONNECTOR_ERROR',
      message: lastError?.message || 'Upstream government connector failed'
    }
  };
};
