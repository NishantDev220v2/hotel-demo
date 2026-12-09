import type { DatabaseSchema } from "../api/types"

const STORAGE_KEY = "kamra_mock_db_v1"

let memoryCache: DatabaseSchema | null = null
let loadingPromise: Promise<DatabaseSchema> | null = null

function dbUrl(): string {
  const base = import.meta.env.BASE_URL || "/"
  return `${base.endsWith("/") ? base : base + "/"}db.json`
}

/**
 * Loads the seed database from /db.json on first run, caches it in memory,
 * and persists all subsequent mutations in localStorage.
 */
export async function loadDb(): Promise<DatabaseSchema> {
  if (memoryCache) return memoryCache

  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DatabaseSchema
      if (
        parsed &&
        Array.isArray(parsed.rooms) &&
        Array.isArray(parsed.users) &&
        Array.isArray(parsed.guestRequests) &&
        parsed.users.some((u) => u.email === "hoteladmin@yopmail.com")
      ) {
        memoryCache = parsed
        return memoryCache
      }
    }
  } catch {
    // Corrupted localStorage entry — fall through to /db.json seed
  }

  if (!loadingPromise) {
    loadingPromise = fetch(dbUrl())
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Failed to load seed database from ${dbUrl()} (${res.status})`)
        }
        const seed = (await res.json()) as DatabaseSchema
        memoryCache = seed
        persistDb(seed)
        return seed
      })
      .finally(() => {
        loadingPromise = null
      })
  }

  return loadingPromise
}

export function persistDb(db: DatabaseSchema): void {
  memoryCache = db
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch (err) {
    console.warn("[kamra mockStorage] Failed to persist db to localStorage", err)
  }
}

export async function getCollection<K extends keyof DatabaseSchema>(
  key: K,
): Promise<DatabaseSchema[K]> {
  const db = await loadDb()
  if (!Array.isArray(db[key])) {
    db[key] = [] as DatabaseSchema[K]
  }
  return db[key]
}

export async function mutateDb<T>(
  mutator: (db: DatabaseSchema) => T | Promise<T>,
  changeMeta?: { doctype?: string; name?: string; is_new?: boolean },
): Promise<T> {
  const db = await loadDb()
  const result = await mutator(db)
  persistDb(db)
  if (changeMeta) {
    emitMockChange(changeMeta)
  }
  return result
}

export async function resetDb(): Promise<DatabaseSchema> {
  memoryCache = null
  localStorage.removeItem(STORAGE_KEY)
  return loadDb()
}

export function emitMockChange(detail: {
  doctype?: string
  name?: string
  is_new?: boolean
} = {}): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("kamra:mock-change", { detail }))
  }
}
