import { Language } from '../shared/types';
import { getAdminToken } from './authSession';
import { handleLocalApi } from './localStoreApi';
import { HtmlInsteadOfJsonError, readJsonSafe } from './safeJson';

let detectedStaticHost = false;

export function isKnownStaticHostname(): boolean {
  if (typeof window === 'undefined') return false;
  const { hostname, protocol } = window.location;
  return protocol === 'file:' || hostname.endsWith('.github.io');
}

export function isStaticHostingEnvironment(): boolean {
  if (isKnownStaticHostname()) {
    detectedStaticHost = true;
    return true;
  }
  return detectedStaticHost;
}

export interface ApiJsonResponse<T> {
  ok: boolean;
  status: number;
  data: T;
  fromStaticFallback: boolean;
}

/**
 * Transparent API client:
 * - Attaches in-memory Teacher/Admin Authorization Bearer token when authenticated.
 * - Uses Express `/api/*` when running with a backend (AI Studio, Cloud Run, Render, local dev).
 * - Automatically falls back to browser-local `localStoreApi` on static hosts (GitHub Pages, `vite preview`).
 */
export async function apiRequestJson<T = unknown>(
  url: string,
  init: RequestInit = {},
  lang: Language = 'vi',
): Promise<ApiJsonResponse<T>> {
  const token = getAdminToken();
  const headers = new Headers(init.headers ?? {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const learnerToken = headers.get('x-learner-token') ?? undefined;
  const authedInit: RequestInit = { ...init, headers };

  // Never permanently skip the real backend for AI lesson generation unless actually on github.io / file:
  const isBackendRequiredAiRoute = url.startsWith('/api/lessons/generate');
  const shouldShortcutStatic = isBackendRequiredAiRoute
    ? isKnownStaticHostname()
    : isStaticHostingEnvironment();

  if (shouldShortcutStatic) {
    const local = await handleLocalApi(url, {
      method: authedInit.method,
      body: authedInit.body,
      authToken: token ?? undefined,
      learnerToken,
    });
    return {
      ok: local.ok,
      status: local.status,
      data: local.data as T,
      fromStaticFallback: true,
    };
  }

  try {
    const res = await fetch(url, authedInit);
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();

    // Static hosts return 404/405 or HTML (index.html / 404.html) for /api/*
    // Note: Do NOT permanently poison detectedStaticHost on transient 5xx proxy HTML pages in AI Studio!
    const isTransientProxyHtml = res.status >= 500 && contentType.includes('text/html');
    if (
      res.status === 405 ||
      (res.status === 404 && !contentType.includes('application/json')) ||
      (contentType.includes('text/html') && !isTransientProxyHtml)
    ) {
      if (!isBackendRequiredAiRoute) {
        detectedStaticHost = true;
      }
      const local = await handleLocalApi(url, {
        method: authedInit.method,
        body: authedInit.body,
        authToken: token ?? undefined,
        learnerToken,
      });
      return {
        ok: local.ok,
        status: local.status,
        data: local.data as T,
        fromStaticFallback: true,
      };
    }

    const data = await readJsonSafe<T>(res, lang);
    // Real backend JSON succeeded -> clear any stale static latch
    detectedStaticHost = false;
    return {
      ok: res.ok,
      status: res.status,
      data,
      fromStaticFallback: false,
    };
  } catch (err) {
    if (err instanceof HtmlInsteadOfJsonError) {
      if (!isBackendRequiredAiRoute) {
        detectedStaticHost = true;
      }
      const local = await handleLocalApi(url, {
        method: authedInit.method,
        body: authedInit.body,
        authToken: token ?? undefined,
        learnerToken,
      });
      return {
        ok: local.ok,
        status: local.status,
        data: local.data as T,
        fromStaticFallback: true,
      };
    }
    throw err;
  }
}
