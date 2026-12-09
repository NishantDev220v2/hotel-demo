import { mockApi } from "./mockApi"
import type { ApiConfig, ApiMode, ApiResponse, DatabaseSchema, ListQueryParams } from "./types"

const rawMode = (import.meta.env.VITE_API_MODE || "mock").toLowerCase()
const mode: ApiMode = rawMode === "rest" ? "rest" : "mock"

export const apiConfig: ApiConfig = {
  mode,
  baseUrl: import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api/v1",
  simulatedDelayMs: 35,
}

export function isMockMode(): boolean {
  return apiConfig.mode === "mock"
}

async function restFetch<T>(endpoint: string, init?: RequestInit): Promise<T> {
  const url = endpoint.startsWith("http")
    ? endpoint
    : `${apiConfig.baseUrl}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers as Record<string, string> | undefined),
    },
    credentials: "include",
  })
  if (!res.ok) {
    const text = await res.text()
    throw Object.assign(new Error(text || `HTTP ${res.status}`), {
      status: res.status,
      body: text,
    })
  }
  return (await res.json()) as T
}

export const apiClient = {
  config: apiConfig,
  isMockMode,

  async get<T extends Record<string, unknown>>(
    collection: keyof DatabaseSchema,
    params?: ListQueryParams,
  ): Promise<ApiResponse<T[]>> {
    if (isMockMode()) return mockApi.get<T>(collection, params)
    const qs = new URLSearchParams()
    if (params?.search) qs.set("search", params.search)
    if (params?.sortBy) qs.set("sortBy", params.sortBy)
    if (params?.sortDir) qs.set("sortDir", params.sortDir)
    if (params?.page) qs.set("page", String(params.page))
    if (params?.limit) qs.set("limit", String(params.limit))
    return restFetch<ApiResponse<T[]>>(`/${String(collection)}?${qs.toString()}`)
  },

  async post<T extends Record<string, unknown>>(
    collection: keyof DatabaseSchema,
    payload: Partial<T>,
  ): Promise<ApiResponse<T>> {
    if (isMockMode()) return mockApi.post<T>(collection, payload)
    return restFetch<ApiResponse<T>>(`/${String(collection)}`, {
      method: "POST",
      body: JSON.stringify(payload),
    })
  },

  async put<T extends Record<string, unknown>>(
    collection: keyof DatabaseSchema,
    id: string,
    payload: Partial<T>,
  ): Promise<ApiResponse<T>> {
    if (isMockMode()) return mockApi.put<T>(collection, id, payload)
    return restFetch<ApiResponse<T>>(`/${String(collection)}/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    })
  },

  async patch<T extends Record<string, unknown>>(
    collection: keyof DatabaseSchema,
    id: string,
    payload: Partial<T>,
  ): Promise<ApiResponse<T>> {
    if (isMockMode()) return mockApi.patch<T>(collection, id, payload)
    return restFetch<ApiResponse<T>>(`/${String(collection)}/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    })
  },

  async del(
    collection: keyof DatabaseSchema,
    id: string,
  ): Promise<{ ok: boolean }> {
    if (isMockMode()) return mockApi.delete(collection, id)
    return restFetch<{ ok: boolean }>(`/${String(collection)}/${encodeURIComponent(id)}`, {
      method: "DELETE",
    })
  },

  async callMethod<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<T> {
    if (isMockMode()) return mockApi.callMethod<T>(method, params)
    const out = await restFetch<{ message: T }>(`/rpc/${method}`, {
      method: "POST",
      body: JSON.stringify(params),
    })
    return out.message
  },

  async handleResourceRequest<T = unknown>(
    path: string,
    init?: RequestInit,
  ): Promise<T> {
    if (isMockMode()) return mockApi.handleResourceRequest<T>(path, init)
    return restFetch<T>(path, init)
  },
}
