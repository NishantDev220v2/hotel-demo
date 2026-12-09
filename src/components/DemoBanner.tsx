/** A thin bar on every page of the public demo (VITE_DEMO_MODE=true): what this is, switch role, talk to Duple. */
import { ROUTER_BASENAME } from "../lib/routing"

const DUPLE_URL = (import.meta.env.VITE_DUPLE_URL || "https://dupleit.com").replace(/\/$/, "")

export default function DemoBanner() {
  if (import.meta.env.VITE_DEMO_MODE !== "true") return null
  const switchRole = () => {
    // Sign out of the demo role and go back to the role picker. This browser's demo data is kept.
    localStorage.removeItem("kamra_mock_session_v1")
    window.location.href = `${ROUTER_BASENAME === "/" ? "" : ROUTER_BASENAME}/login`
  }
  return (
    <div className="w-full bg-[#0E1428] px-4 py-1.5 text-center text-[12px] text-white">
      <strong className="text-[#FBA92A]">Live demo by Duple.</strong> A made-up hotel; your changes stay in this browser only.
      <button type="button" onClick={switchRole} className="ml-3 font-semibold underline underline-offset-2 hover:text-[#FBA92A]">
        Switch role
      </button>
      <a href={`${DUPLE_URL}/contact`} className="ml-3 font-semibold underline underline-offset-2 hover:text-[#FBA92A]">
        Talk to Duple
      </a>
    </div>
  )
}
