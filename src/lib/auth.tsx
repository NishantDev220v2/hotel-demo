import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { useNavigate } from "react-router-dom"

import { isNetworkError, logout, whoami } from "./api"
import { hasPerm, type Can } from "./can"
import { authService, type DemoRoleKey } from "../services/auth/authService"

// Single source of auth truth for the app. Any component reads it via useAuth();
// route guards (RequireAuth) redirect based on it, so the URL always reflects
// the real auth state.
type Status = "loading" | "anon" | "authed"

interface AuthValue {
  status: Status
  user: string | null
  roles: string[]
  isDemo: boolean
  accessMode: "demo" | "standard"
  demoRole: DemoRoleKey | null
  /** Frappe permission types per doctype (null = older server) */
  can: Can
  /** May this user do `ptype` on `doctype`? Role list = fallback only. */
  allowed: (doctype: string, ptype: string, fallbackRoles?: string[]) => boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
  enterDemoMode: (role: DemoRoleKey) => Promise<void>
  switchDemoRole: (role: DemoRoleKey) => Promise<void>
  exitDemo: () => Promise<void>
}

const AuthCtx = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const v = useContext(AuthCtx)
  if (!v) throw new Error("useAuth must be used within <AuthProvider>")
  return v
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading")
  const [user, setUser] = useState<string | null>(null)
  const [roles, setRoles] = useState<string[]>([])
  const [can, setCan] = useState<Can>(null)
  const [isDemo, setIsDemo] = useState(false)
  const [accessMode, setAccessMode] = useState<"demo" | "standard">("standard")
  const [demoRole, setDemoRole] = useState<DemoRoleKey | null>(null)
  const navigate = useNavigate()
  const statusRef = useRef<Status>("loading")
  statusRef.current = status

  const refresh = useCallback(async () => {
    try {
      const w = await whoami()
      if (w.user === "Guest") {
        // the session really ended (not a network problem) - leave a note
        // for the login screen when it happened mid-work
        if (statusRef.current === "authed")
          sessionStorage.setItem("kamra_session_ended", "1")
        setStatus("anon")
        setUser(null)
        setRoles([])
        setIsDemo(false)
        setAccessMode("standard")
        setDemoRole(null)
      } else {
        setStatus("authed")
        setUser(w.full_name || w.user)
        setRoles(w.roles)
        setCan(w.can ?? null)
        setIsDemo(Boolean(w.isDemo))
        setAccessMode(w.accessMode ?? (w.isDemo ? "demo" : "standard"))
        setDemoRole(w.demoRole ?? null)
      }
    } catch (e) {
      // an unreachable server is NOT a sign-out: keep the session and let
      // the connection banner + screen polling recover on their own
      if (isNetworkError(e)) {
        if (statusRef.current === "loading") setTimeout(refresh, 4000)
        return
      }
      if (statusRef.current === "authed")
        sessionStorage.setItem("kamra_session_ended", "1")
      setStatus("anon")
      setUser(null)
      setRoles([])
      setIsDemo(false)
      setAccessMode("standard")
      setDemoRole(null)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  // A stale/expired session surfaces as a 401/403 on some background call. The
  // api layer emits this event; we re-check and, if the session is really gone,
  // drop to anon so RequireAuth redirects to /login instead of leaving a dead
  // screen showing a 403.
  useEffect(() => {
    const onAuthError = () => {
      // only meaningful once we're past the initial load
      if (status !== "loading") refresh()
    }
    window.addEventListener("kamra:auth-error", onAuthError)
    return () => window.removeEventListener("kamra:auth-error", onAuthError)
  }, [refresh, status])

  const signOut = useCallback(async () => {
    await logout().catch(() => undefined)
    setStatus("anon")
    setUser(null)
    setRoles([])
    setIsDemo(false)
    setAccessMode("standard")
    setDemoRole(null)
    navigate("/login", { replace: true })
  }, [navigate])

  const enterDemoMode = useCallback(
    async (role: DemoRoleKey) => {
      const { session, route } = await authService.enterDemoMode(role)
      setStatus("authed")
      setUser(session.full_name || session.user)
      setRoles(session.roles)
      setCan(null)
      setIsDemo(true)
      setAccessMode("demo")
      setDemoRole(session.demoRole ?? role)
      navigate(route, { replace: true })
    },
    [navigate],
  )

  const switchDemoRole = useCallback(
    async (role: DemoRoleKey) => {
      await enterDemoMode(role)
    },
    [enterDemoMode],
  )

  const exitDemo = useCallback(async () => {
    await signOut()
  }, [signOut])

  const allowed = useCallback(
    (doctype: string, ptype: string, fallbackRoles: string[] = []) =>
      hasPerm(can, roles, doctype, ptype, fallbackRoles),
    [can, roles],
  )

  return (
    <AuthCtx.Provider
      value={{
        status,
        user,
        roles,
        isDemo,
        accessMode,
        demoRole,
        can,
        allowed,
        refresh,
        signOut,
        enterDemoMode,
        switchDemoRole,
        exitDemo,
      }}
    >
      {children}
    </AuthCtx.Provider>
  )
}
