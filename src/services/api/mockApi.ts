import { getCollection, mutateDb } from "../storage/mockStorage"
import {
  applyQuery,
  createDocType,
  deleteDocType,
  getDocType,
  listDocType,
  updateDocType,
} from "./mockCrud"
import { handleKamraMethod } from "./mockHandlers"
import type { ApiResponse, DatabaseSchema, ListQueryParams } from "./types"

const SIMULATED_DELAY_MS = 35

function delay(ms = SIMULATED_DELAY_MS): Promise<void> {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve()
}

export const mockApi = {
  async get<T extends Record<string, unknown>>(
    collection: keyof DatabaseSchema,
    params?: ListQueryParams,
  ): Promise<ApiResponse<T[]>> {
    await delay()
    const rows = (await getCollection(collection)) as T[]
    const { items, total } = applyQuery(rows, params)
    return {
      data: items,
      meta: {
        total,
        page: params?.page ?? 1,
        limit: params?.limit ?? total,
      },
    }
  },

  async getById<T extends Record<string, unknown>>(
    collection: keyof DatabaseSchema,
    id: string,
  ): Promise<ApiResponse<T>> {
    await delay()
    const rows = (await getCollection(collection)) as T[]
    const found = rows.find((r) => r.id === id || r.name === id)
    if (!found) {
      throw Object.assign(new Error(`Record ${id} not found in ${String(collection)}`), {
        status: 404,
      })
    }
    return { data: found }
  },

  async post<T extends Record<string, unknown>>(
    collection: keyof DatabaseSchema,
    payload: Partial<T>,
  ): Promise<ApiResponse<T>> {
    await delay()
    const created = await mutateDb((db) => {
      const list = (db[collection] ?? []) as T[]
      const id = String(payload.id || payload.name || `${String(collection).slice(0, 3).toUpperCase()}-${Date.now()}`)
      const rec = { id, name: id, ...payload } as unknown as T
      list.unshift(rec)
      db[collection] = list as DatabaseSchema[typeof collection]
      return rec
    })
    return { data: created }
  },

  async put<T extends Record<string, unknown>>(
    collection: keyof DatabaseSchema,
    id: string,
    payload: Partial<T>,
  ): Promise<ApiResponse<T>> {
    await delay()
    const updated = await mutateDb((db) => {
      const list = (db[collection] ?? []) as T[]
      const idx = list.findIndex((r) => r.id === id || r.name === id)
      if (idx === -1) {
        throw Object.assign(new Error(`Record ${id} not found`), { status: 404 })
      }
      list[idx] = { ...list[idx], ...payload }
      return list[idx]
    })
    return { data: updated }
  },

  async patch<T extends Record<string, unknown>>(
    collection: keyof DatabaseSchema,
    id: string,
    payload: Partial<T>,
  ): Promise<ApiResponse<T>> {
    return this.put(collection, id, payload)
  },

  async delete(
    collection: keyof DatabaseSchema,
    id: string,
  ): Promise<{ ok: boolean }> {
    await delay()
    await mutateDb((db) => {
      const list = (db[collection] ?? []) as Record<string, unknown>[]
      const idx = list.findIndex((r) => r.id === id || r.name === id)
      if (idx === -1) {
        throw Object.assign(new Error(`Record ${id} not found`), { status: 404 })
      }
      list.splice(idx, 1)
    })
    return { ok: true }
  },

  async callMethod<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<T> {
    await delay()
    return (await handleKamraMethod(method, params)) as T
  },

  async handleResourceRequest<T = unknown>(
    path: string,
    init?: RequestInit,
  ): Promise<T> {
    await delay()
    const [rawPath, rawQuery] = path.split("?")
    const prefix = "/api/resource/"
    const rest = rawPath.slice(rawPath.indexOf(prefix) + prefix.length)
    const parts = rest.split("/").filter(Boolean).map(decodeURIComponent)
    const doctype = parts[0]
    const docname = parts[1]
    const method = (init?.method || "GET").toUpperCase()
    const body = init?.body && typeof init.body === "string"
      ? (JSON.parse(init.body) as Record<string, unknown>)
      : {}

    if (method === "GET" && !docname) {
      const sp = new URLSearchParams(rawQuery || "")
      const fields = sp.get("fields") ? JSON.parse(sp.get("fields")!) : undefined
      const filters = sp.get("filters") ? JSON.parse(sp.get("filters")!) : undefined
      const orFilters = sp.get("or_filters") ? JSON.parse(sp.get("or_filters")!) : undefined
      const orderBy = sp.get("order_by") || undefined
      const limit = sp.get("limit_page_length") ? Number(sp.get("limit_page_length")) : undefined
      const start = sp.get("limit_start") ? Number(sp.get("limit_start")) : undefined
      const data = await listDocType(doctype, { fields, filters, orFilters, orderBy, limit, start })
      return { data } as T
    }

    if (method === "GET" && docname) {
      const data = await getDocType(doctype, docname)
      return { data } as T
    }

    if (method === "POST") {
      return (await createDocType(doctype, body)) as T
    }

    if ((method === "PUT" || method === "PATCH") && docname) {
      return (await updateDocType(doctype, docname, body)) as T
    }

    if (method === "DELETE" && docname) {
      return (await deleteDocType(doctype, docname)) as T
    }

    throw Object.assign(new Error(`Unsupported resource request: ${method} ${path}`), {
      status: 400,
    })
  },
}
