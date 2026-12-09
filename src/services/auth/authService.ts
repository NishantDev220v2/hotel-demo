import { loadDb, mutateDb } from "../storage/mockStorage"
import type { UserEntity } from "../api/types"

const SESSION_KEY = "kamra_mock_session_v1"

export type DemoRoleKey =
  | "system_admin"
  | "hotel_admin"
  | "front_desk"
  | "housekeeping"
  | "restaurant"
  | "revenue"
  | "finance"

export interface DemoRoleConfig {
  key: DemoRoleKey
  label: string
  email: string
  fullName: string
  roles: string[]
  defaultRoute: string
}

export const DEMO_ROLES: DemoRoleConfig[] = [
  {
    key: "system_admin",
    label: "System Admin",
    email: "admin@example.com",
    fullName: "System Administrator",
    roles: [
      "System Administrator",
      "Administrator",
      "System Manager",
      "Hotel Admin",
      "Front Desk",
      "Housekeeping",
      "Housekeeping Supervisor",
      "F&B Manager",
      "Revenue Manager",
      "Finance",
      "Night Auditor",
      "Kamra Agent",
    ],
    defaultRoute: "/dashboard",
  },
  {
    key: "hotel_admin",
    label: "Hotel Admin (GM)",
    email: "hoteladmin@example.com",
    fullName: "Arjun Mehta (GM)",
    roles: [
      "Hotel Admin",
      "Front Desk",
      "Housekeeping",
      "Housekeeping Supervisor",
      "F&B Manager",
      "Revenue Manager",
      "Finance",
      "Night Auditor",
    ],
    defaultRoute: "/",
  },
  {
    key: "front_desk",
    label: "Front Desk",
    email: "frontdesk@example.com",
    fullName: "Priya Nair",
    roles: ["Front Desk"],
    defaultRoute: "/",
  },
  {
    key: "housekeeping",
    label: "Housekeeping Mgr",
    email: "housekeeping@example.com",
    fullName: "Sunita Devi",
    roles: ["Housekeeping", "Housekeeping Supervisor"],
    defaultRoute: "/housekeeping-board",
  },
  {
    key: "restaurant",
    label: "Restaurant Mgr",
    email: "restaurant@example.com",
    fullName: "Kabir Malhotra",
    roles: ["F&B Manager"],
    defaultRoute: "/pos-dashboard",
  },
  {
    key: "revenue",
    label: "Revenue Mgr",
    email: "revenue@example.com",
    fullName: "Ritu Kapoor",
    roles: ["Revenue Manager"],
    defaultRoute: "/dashboard",
  },
  {
    key: "finance",
    label: "Finance Mgr",
    email: "finance@example.com",
    fullName: "Rajesh Sharma",
    roles: ["Finance", "Night Auditor"],
    defaultRoute: "/billing",
  },
]

export interface MockSession {
  user: string
  email: string
  full_name: string
  roles: string[]
  property: string
  logged_in_at: string
  isDemo?: boolean
  accessMode?: "demo" | "standard"
  demoRole?: DemoRoleKey | null
}

export interface WhoAmIResponse {
  user: string
  full_name: string
  roles: string[]
  can?: Record<string, string[]>
  isDemo?: boolean
  accessMode?: "demo" | "standard"
  demoRole?: DemoRoleKey | null
}

export function getStoredSession(): MockSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as MockSession
    return parsed?.user ? parsed : null
  } catch {
    return null
  }
}

function saveSession(session: MockSession | null): void {
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    } else {
      localStorage.removeItem(SESSION_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

export const authService = {
  async login(usr: string, pwd: string): Promise<MockSession> {
    const db = await loadDb()
    const identifier = usr.trim().toLowerCase()
    const found = db.users.find(
      (u: UserEntity) =>
        u.enabled === 1 &&
        (u.email.toLowerCase() === identifier ||
          u.username.toLowerCase() === identifier ||
          u.name.toLowerCase() === identifier) &&
        u.password === pwd,
    )

    if (!found) {
      throw Object.assign(new Error("Invalid login credentials"), {
        status: 401,
        body: JSON.stringify({
          exc_type: "AuthenticationError",
          exception: "frappe.exceptions.AuthenticationError: Incorrect email or password",
        }),
      })
    }

    const session: MockSession = {
      user: found.email,
      email: found.email,
      full_name: found.full_name,
      roles: found.roles,
      property: found.property || "Duple Demo Hotel",
      logged_in_at: new Date().toISOString(),
      isDemo: false,
      accessMode: "standard",
      demoRole: null,
    }
    saveSession(session)

    await mutateDb((draft) => {
      const u = draft.users.find((x) => x.id === found.id)
      if (u) u.last_login = session.logged_in_at
    })

    return session
  },

  async enterDemoMode(roleKey: DemoRoleKey): Promise<{ session: MockSession; route: string }> {
    const cfg = DEMO_ROLES.find((r) => r.key === roleKey) ?? DEMO_ROLES[0]
    let matchedUser: UserEntity | undefined
    let property = "Duple Demo Hotel"
    try {
      const db = await loadDb()
      matchedUser = db.users.find((u) => u.email.toLowerCase() === cfg.email.toLowerCase())
      property = matchedUser?.property || db.hotel?.[0]?.name || property
    } catch {
      // fall back to static DEMO_ROLES config
    }

    const session: MockSession = {
      user: matchedUser?.email ?? cfg.email,
      email: matchedUser?.email ?? cfg.email,
      full_name: matchedUser?.full_name ?? cfg.fullName,
      roles: matchedUser?.roles?.length ? matchedUser.roles : cfg.roles,
      property,
      logged_in_at: new Date().toISOString(),
      isDemo: true,
      accessMode: "demo",
      demoRole: cfg.key,
    }
    saveSession(session)
    try {
      localStorage.setItem("kamra_property", property)
      sessionStorage.removeItem("kamra_session_ended")
    } catch {
      // ignore
    }
    return { session, route: cfg.defaultRoute }
  },

  async logout(): Promise<void> {
    saveSession(null)
  },

  async whoami(): Promise<WhoAmIResponse> {
    const session = getStoredSession()
    if (!session) {
      return {
        user: "Guest",
        full_name: "Guest",
        roles: [],
        isDemo: false,
        accessMode: "standard",
        demoRole: null,
      }
    }
    if (session.isDemo) {
      return {
        user: session.user,
        full_name: session.full_name,
        roles: session.roles,
        can: undefined,
        isDemo: true,
        accessMode: "demo",
        demoRole: session.demoRole ?? null,
      }
    }
    const db = await loadDb()
    const userRecord = db.users.find((u) => u.email === session.user)
    const roles = userRecord?.roles ?? session.roles
    return {
      user: session.user,
      full_name: userRecord?.full_name ?? session.full_name,
      roles,
      can: undefined,
      isDemo: false,
      accessMode: "standard",
      demoRole: null,
    }
  },

  async requestPasswordReset(email: string): Promise<{ ok: boolean }> {
    const db = await loadDb()
    const exists = db.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())
    return { ok: exists || true }
  },

  async updatePassword(opts: {
    new_password: string
    old_password?: string
  }): Promise<{ ok: boolean }> {
    const session = getStoredSession()
    if (!session) {
      throw Object.assign(new Error("Not signed in"), { status: 401 })
    }
    await mutateDb((db) => {
      const u = db.users.find((x) => x.email === session.user)
      if (!u) return
      if (opts.old_password && u.password !== opts.old_password) {
        throw Object.assign(new Error("Current password is incorrect"), {
          status: 400,
          body: JSON.stringify({ exception: "ValidationError: Current password is incorrect" }),
        })
      }
      u.password = opts.new_password
    })
    return { ok: true }
  },
}
