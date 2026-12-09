// The SPA is served at /kamra in production and at / by the Vite dev server.
// The standalone demo build is served at the root; the Frappe build at /kamra.
export const ROUTER_BASENAME = import.meta.env.PROD && import.meta.env.VITE_STANDALONE !== "true" ? "/kamra" : "/"

// Prefix an in-app path with the basename for a full-page navigation
// (window.location), which the router's own navigate() would otherwise add.
export function toFullPath(path: string): string {
  const base = ROUTER_BASENAME === "/" ? "" : ROUTER_BASENAME
  return base + (path.startsWith("/") ? path : "/" + path)
}
