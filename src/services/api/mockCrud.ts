import { getCollection, loadDb, mutateDb } from "../storage/mockStorage"
import type { DatabaseSchema, ListQueryParams } from "./types"

export const DOCTYPE_COLLECTION_MAP: Record<string, keyof DatabaseSchema> = {
  Room: "rooms",
  "Room Type": "roomTypes",
  Floor: "floors",
  Guest: "guests",
  Reservation: "reservations",
  Folio: "folios",
  Property: "hotel",
  Ingredient: "menuItems",
  "POS Outlet": "hotelSettings",
  "Corporate Account": "enquiries",
  "Venue Booking": "enquiries",
  "Transaction Code": "ratePlans",
  "Payment Gateway Settings": "hotelSettings",
  "ZATCA Settings": "hotelSettings",
  "AI Assistant Settings": "hotelSettings",
  "Rate Plan": "ratePlans",
  "Housekeeping Task": "housekeepingTasks",
  Payment: "payments",
  Invoice: "invoices",
  Expense: "expenses",
  Staff: "staff",
  Department: "departments",
}

function matchFilter(row: Record<string, unknown>, cond: (string | number)[]): boolean {
  // Frappe filter tuple can be [field, op, val] or [doctype, field, op, val]
  const [field, op, val] = cond.length === 4 ? [cond[1], cond[2], cond[3]] : cond
  const f = String(field)
  const operator = String(op).toLowerCase()
  const actual = row[f]

  if (operator === "=" || operator === "==") return String(actual ?? "") === String(val ?? "")
  if (operator === "!=") return String(actual ?? "") !== String(val ?? "")
  if (operator === "like") {
    const needle = String(val ?? "").replace(/%/g, "").toLowerCase()
    return String(actual ?? "").toLowerCase().includes(needle)
  }
  if (operator === "in" && Array.isArray(val)) {
    return val.map(String).includes(String(actual ?? ""))
  }
  if (operator === ">") return Number(actual) > Number(val)
  if (operator === ">=") return Number(actual) >= Number(val)
  if (operator === "<") return Number(actual) < Number(val)
  if (operator === "<=") return Number(actual) <= Number(val)
  if (operator === "is") {
    return String(val).toLowerCase() === "set" ? actual != null && actual !== "" : actual == null || actual === ""
  }
  return true
}

export function applyQuery<T extends Record<string, unknown>>(
  items: T[],
  params?: ListQueryParams,
): { items: T[]; total: number } {
  let out = [...items]

  if (params?.search) {
    const q = params.search.trim().toLowerCase()
    if (q) {
      out = out.filter((row) =>
        Object.values(row).some((v) =>
          v != null && String(v).toLowerCase().includes(q),
        ),
      )
    }
  }

  if (params?.filters) {
    for (const [k, v] of Object.entries(params.filters)) {
      if (v === undefined || v === null || v === "") continue
      out = out.filter((row) => String(row[k] ?? "") === String(v))
    }
  }

  if (params?.sortBy) {
    const field = params.sortBy
    const dir = params.sortDir === "desc" ? -1 : 1
    out.sort((a, b) => {
      const av = a[field]
      const bv = b[field]
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir
      return String(av).localeCompare(String(bv)) * dir
    })
  }

  const total = out.length
  if (params?.page && params?.limit) {
    const start = (params.page - 1) * params.limit
    out = out.slice(start, start + params.limit)
  } else if (params?.limit) {
    out = out.slice(0, params.limit)
  }

  return { items: out, total }
}

export async function listDocType(
  doctype: string,
  opts: {
    fields?: string[]
    filters?: (string | number)[][]
    orFilters?: (string | number)[][]
    orderBy?: string
    limit?: number
    start?: number
  } = {},
): Promise<Record<string, unknown>[]> {
  const key = DOCTYPE_COLLECTION_MAP[doctype]
  if (!key) return []
  const rows = (await getCollection(key)) as Record<string, unknown>[]
  let out = [...rows]

  if (opts.filters?.length) {
    out = out.filter((row) => opts.filters!.every((c) => matchFilter(row, c)))
  }
  if (opts.orFilters?.length) {
    out = out.filter((row) => opts.orFilters!.some((c) => matchFilter(row, c)))
  }
  if (opts.orderBy) {
    const firstPart = opts.orderBy.split(",")[0].trim()
    const [rawField, rawDir] = firstPart.split(/\s+/)
    const field = rawField.replace(/^`[^`]+`\./, "")
    const dir = rawDir?.toLowerCase() === "desc" ? -1 : 1
    out.sort((a, b) => {
      const av = a[field]
      const bv = b[field]
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir
      return String(av).localeCompare(String(bv)) * dir
    })
  }

  const start = opts.start ?? 0
  const limit = opts.limit ?? 100
  return out.slice(start, start + limit)
}

export async function getDocType(
  doctype: string,
  name: string,
): Promise<Record<string, unknown>> {
  const key = DOCTYPE_COLLECTION_MAP[doctype]
  if (!key) {
    throw Object.assign(new Error(`${doctype} ${name} not found`), { status: 404 })
  }
  const db = await loadDb()
  const rows = (db[key] ?? []) as Record<string, unknown>[]
  const found = rows.find((r) => r.name === name || r.id === name)
  if (!found) {
    throw Object.assign(new Error(`${doctype} ${name} not found`), { status: 404 })
  }
  return found
}

export async function createDocType(
  doctype: string,
  data: Record<string, unknown>,
): Promise<{ data: Record<string, unknown> }> {
  const key = DOCTYPE_COLLECTION_MAP[doctype]
  if (!key) return { data: { name: `${doctype}-${Date.now()}`, ...data } }

  const created = await mutateDb(
    (db) => {
      const list = (db[key] ?? []) as Record<string, unknown>[]
      const prefix = doctype.slice(0, 3).toUpperCase()
      const id = String(
        data.name ||
          data.room_number && doctype === "Room" ? `RM-${data.room_number}` :
          data.floor_name && doctype === "Floor" ? data.floor_name :
          data.room_type_name && doctype === "Room Type" ? data.room_type_name :
          `${prefix}-${Date.now().toString().slice(-5)}`,
      )
      const record: Record<string, unknown> = {
        id,
        name: id,
        property: "Duple Demo Hotel",
        ...data,
      }
      list.unshift(record)
      db[key] = list as DatabaseSchema[typeof key]
      return record
    },
    { doctype, is_new: true },
  )
  return { data: created }
}

export async function updateDocType(
  doctype: string,
  name: string,
  data: Record<string, unknown>,
): Promise<{ data: Record<string, unknown> }> {
  const key = DOCTYPE_COLLECTION_MAP[doctype]
  if (!key) return { data: { name, ...data } }

  const updated = await mutateDb(
    (db) => {
      const list = (db[key] ?? []) as Record<string, unknown>[]
      const idx = list.findIndex((r) => r.name === name || r.id === name)
      if (idx === -1) {
        throw Object.assign(new Error(`${doctype} ${name} not found`), { status: 404 })
      }
      list[idx] = { ...list[idx], ...data }
      return list[idx]
    },
    { doctype, name },
  )
  return { data: updated }
}

export async function deleteDocType(
  doctype: string,
  name: string,
): Promise<{ message: string }> {
  const key = DOCTYPE_COLLECTION_MAP[doctype]
  if (!key) return { message: "ok" }

  await mutateDb(
    (db) => {
      const list = (db[key] ?? []) as Record<string, unknown>[]
      const idx = list.findIndex((r) => r.name === name || r.id === name)
      if (idx === -1) {
        throw Object.assign(new Error(`${doctype} ${name} not found`), { status: 404 })
      }
      list.splice(idx, 1)
    },
    { doctype, name },
  )
  return { message: "ok" }
}
