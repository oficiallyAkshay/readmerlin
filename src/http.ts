/** The one user-agent every outgoing request carries. */
export const USER_AGENT = "readmerlin (+https://github.com/oficiallyAkshay/readmerlin)";
/** The time limit of a request that names none. */
export const DEFAULT_TIMEOUT_MS = 8000;

export interface RequestOptions {
  method?: "GET" | "HEAD";
  accept?: string;
  redirect?: "follow";
  timeoutMs?: number;
}

/** One outgoing request: the shared user-agent and a time limit for every call. */
export function request(fetchFn: typeof fetch, url: string, opts: RequestOptions = {}): Promise<Response> {
  return fetchFn(url, {
    method: opts.method,
    redirect: opts.redirect,
    headers: { "user-agent": USER_AGENT, ...(opts.accept ? { accept: opts.accept } : {}) },
    signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
}
