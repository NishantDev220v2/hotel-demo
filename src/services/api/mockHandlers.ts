import { authService } from "../auth/authService"
import { loadDb, mutateDb } from "../storage/mockStorage"
import type {
  DatabaseSchema,
  FolioEntity,
  GuestEntity,
  HousekeepingTaskEntity,
  PaymentEntity,
  ReservationEntity,
  RoomEntity,
} from "./types"

function addDays(base: string, delta: number): string {
  const d = new Date(base + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() + delta)
  return d.toISOString().slice(0, 10)
}

function daysBetween(start: string, end: string): number {
  const s = new Date(start + "T00:00:00Z").getTime()
  const e = new Date(end + "T00:00:00Z").getTime()
  return Math.max(0, Math.round((e - s) / 86400000))
}

function businessDate(db: DatabaseSchema): string {
  return db.hotel[0]?.business_date || "2026-12-02"
}

function toReservationRow(r: ReservationEntity) {
  return {
    name: r.name,
    guest_name: r.guest_name,
    room_type: r.room_type,
    room: r.room,
    status: r.status,
    source: r.source,
    check_in_date: r.check_in_date,
    check_out_date: r.check_out_date,
    nights: r.nights,
    adults: r.adults,
    children: r.children,
    special_requests: r.special_requests,
    channel: r.channel,
    precheckin_status: r.precheckin_status,
    eta: r.eta,
    precheckin_token: r.precheckin_token,
    booked_by_name: r.booked_by_name,
    booked_by_phone: r.booked_by_phone,
    booker_relation: r.booker_relation,
    contact_preference: r.contact_preference,
    company: r.company,
    paid_total: r.paid_total,
    balance_due: r.balance_due,
  }
}

function toRoomRow(rm: RoomEntity) {
  return {
    name: rm.name,
    room_number: rm.room_number,
    room_type: rm.room_type,
    floor: rm.floor,
    housekeeping_status: rm.housekeeping_status,
    occupancy_status: rm.occupancy_status,
    block: rm.block ?? null,
  }
}

function calcDashboardMetrics(db: DatabaseSchema) {
  const today = businessDate(db)
  const totalRooms = db.rooms.length
  const occupiedRooms = db.rooms.filter((r) => r.occupancy_status === "Occupied").length
  const vacantRooms = totalRooms - occupiedRooms
  const occPct = totalRooms ? Math.round((occupiedRooms / totalRooms) * 100) : 0

  const arrivals = db.reservations.filter(
    (r) => r.check_in_date === today && ["Confirmed", "Pending"].includes(r.status),
  )
  const departures = db.reservations.filter(
    (r) => r.check_out_date === today && r.status === "Checked In",
  )
  const inHouse = db.reservations.filter((r) => r.status === "Checked In")
  const noShows = db.reservations.filter((r) => r.status === "No Show")

  const revenueToday = inHouse.reduce((s, r) => s + (r.room_rate || 0), 0)
  const collectionsToday = db.payments
    .filter((p) => p.date === today && p.status === "Completed")
    .reduce((s, p) => s + p.amount, 0)
  const outstanding = db.folios
    .filter((f) => f.status === "Open")
    .reduce((s, f) => s + f.balance, 0)

  const hkCounts: Record<string, number> = {
    Clean: 0,
    Dirty: 0,
    Inspected: 0,
    "Out of Order": 0,
  }
  for (const r of db.rooms) {
    hkCounts[r.housekeeping_status] = (hkCounts[r.housekeeping_status] || 0) + 1
  }

  const openTasks = db.housekeepingTasks.filter(
    (t) => t.status === "Pending" || t.status === "In Progress",
  ).length

  const adr = occupiedRooms ? Math.round(revenueToday / occupiedRooms) : 6500
  const revpar = totalRooms ? Math.round(revenueToday / totalRooms) : 0

  return {
    today,
    totalRooms,
    occupiedRooms,
    vacantRooms,
    occPct,
    arrivals,
    departures,
    inHouse,
    noShows,
    revenueToday,
    collectionsToday,
    outstanding,
    hkCounts,
    openTasks,
    adr,
    revpar,
  }
}

export async function handleKamraMethod(
  method: string,
  params: Record<string, unknown> = {},
): Promise<unknown> {
  const db = await loadDb()
  const today = businessDate(db)

  switch (method) {
    // -------------------------------------------------------------------------
    // Auth, Site Info & Core Config
    // -------------------------------------------------------------------------
    case "kamra.api.whoami":
      return authService.whoami()

    case "kamra.api.csrf_token":
      return "mock-csrf-token"

    case "kamra.public_api.site_info":
      return {
        demo_mode: true,
        version: "2.0.0",
        app: "kamra",
        site: "kamra.mock",
        channel: "prototype",
        brand_name: db.hotel[0]?.property_name || "Duple Demo Hotel",
        brand_logo: null,
      }

    case "kamra.public_api.default_property":
      return db.hotel[0]?.name || "Duple Demo Hotel"

    case "kamra.languages.enabled_ui_languages":
      return { enabled: ["en"] }

    case "kamra.api.enabled_modules":
      return db.hotel[0]?.enabled_modules ?? []

    case "kamra.api.my_properties":
      return db.hotel.map((h) => ({
        name: h.name,
        property_name: h.property_name,
        city: h.city,
      }))

    case "kamra.api.property_locale":
      return {
        currency: db.hotel[0]?.currency || "INR",
        country: db.hotel[0]?.country || "India",
        timezone: db.hotel[0]?.timezone || "Asia/Kolkata",
        sells_alcohol: true,
      }

    case "kamra.api.localization_countries":
      return ["India", "United Arab Emirates", "United Kingdom", "United States", "Singapore"]

    // -------------------------------------------------------------------------
    // Dashboard & Today
    // -------------------------------------------------------------------------
    case "kamra.api.front_desk_snapshot": {
      const targetDate = String(params.date || today)
      const arrivals = db.reservations
        .filter((r) => r.check_in_date === targetDate && ["Confirmed", "Pending"].includes(r.status))
        .map(toReservationRow)
      const departures = db.reservations
        .filter((r) => r.check_out_date === targetDate && r.status === "Checked In")
        .map(toReservationRow)
      const inHouse = db.reservations
        .filter((r) => r.status === "Checked In")
        .map(toReservationRow)
      return {
        date: targetDate,
        business_date: today,
        arrivals,
        departures,
        in_house: inHouse,
        rooms: db.rooms.map(toRoomRow),
        minutes_saved_30d: 420,
      }
    }

    case "kamra.dashboards.property_dashboard": {
      const m = calcDashboardMetrics(db)
      return {
        property_name: db.hotel[0]?.property_name || "Duple Demo Hotel",
        date: m.today,
        total_rooms: m.totalRooms,
        occupancy_pct: m.occPct,
        arrivals: m.arrivals.length,
        departures: m.departures.length,
        in_house: m.inHouse.length,
        no_shows: m.noShows.length,
        revenue_today: m.revenueToday,
        collections_today: m.collectionsToday,
        statistics: {
          mtd_occupancy_pct: Math.min(95, m.occPct + 8),
          mtd_revenue: m.revenueToday * 14,
          adr: m.adr,
          revpar: m.revpar,
          rooms_sold_mtd: m.occupiedRooms * 14,
        },
        housekeeping: {
          room_status: m.hkCounts,
          occupied: m.occupiedRooms,
          vacant: m.vacantRooms,
          open_tasks: m.openTasks,
          overdue_tasks: 1,
        },
        finance: {
          collections_today: m.collectionsToday,
          outstanding: m.outstanding,
          open_folios: db.folios.filter((f) => f.status === "Open").length,
        },
        comparison: {
          financial_year_start: "2026-04-01",
          periods: [
            {
              id: "today",
              from_date: m.today,
              to_date: m.today,
              ly_from_date: "2025-12-02",
              ly_to_date: "2025-12-02",
              this_year: {
                occupancy_pct: m.occPct,
                rooms_sold: m.occupiedRooms,
                room_revenue: m.revenueToday,
                total_revenue: Math.round(m.revenueToday * 1.18),
                adr: m.adr,
                revpar: m.revpar,
              },
              last_year: {
                occupancy_pct: Math.max(20, m.occPct - 6),
                rooms_sold: Math.max(5, m.occupiedRooms - 2),
                room_revenue: Math.round(m.revenueToday * 0.85),
                total_revenue: Math.round(m.revenueToday * 1.02),
                adr: Math.round(m.adr * 0.92),
                revpar: Math.round(m.revpar * 0.85),
              },
              change_pct: {
                occupancy_pct: 6,
                rooms_sold: 15,
                room_revenue: 17.6,
                total_revenue: 15.7,
                adr: 8.7,
                revpar: 17.6,
              },
            },
          ],
        },
      }
    }

    case "kamra.dashboards.portfolio_dashboard": {
      const m = calcDashboardMetrics(db)
      const prop = db.hotel[0]
      return {
        date: m.today,
        totals: {
          properties: db.hotel.length,
          total_rooms: m.totalRooms,
          occupancy_pct: m.occPct,
          arrivals: m.arrivals.length,
          departures: m.departures.length,
          in_house: m.inHouse.length,
          revenue_today: m.revenueToday,
          collections_today: m.collectionsToday,
          outstanding: m.outstanding,
        },
        properties: [
          {
            property: prop?.name || "Duple Demo Hotel",
            property_name: prop?.property_name || "Duple Demo Hotel",
            total_rooms: m.totalRooms,
            occupancy_pct: m.occPct,
            arrivals: m.arrivals.length,
            departures: m.departures.length,
            in_house: m.inHouse.length,
            revenue_today: m.revenueToday,
            collections_today: m.collectionsToday,
            outstanding: m.outstanding,
          },
        ],
      }
    }

    case "kamra.dashboards.occupancy_forecast": {
      const total = db.rooms.length || 32
      const days = Array.from({ length: 90 }, (_, i) => {
        const d = addDays(today, i)
        const booked = db.reservations.filter(
          (r) =>
            ["Confirmed", "Checked In"].includes(r.status) &&
            r.check_in_date <= d &&
            r.check_out_date > d,
        ).length
        const occ = Math.round((booked / total) * 100)
        return {
          date: d,
          booked,
          held: 0,
          available: Math.max(0, total - booked),
          occupancy_pct: occ,
          occupancy_with_holds_pct: occ,
        }
      })
      return { days }
    }

    case "kamra.today_layout.get_today_layout":
      return { layout: null, is_default: true }

    case "kamra.health.update_nag":
      return { available: false }

    case "kamra.onboarding.setup_checklist":
      return {
        percent: 100,
        done: 4,
        total: 4,
        complete: true,
        steps: [
          { id: "property", title: "Property details", done: true },
          { id: "rooms", title: "Rooms & room types", done: true },
          { id: "rates", title: "Rate plans", done: true },
          { id: "staff", title: "Team & roles", done: true },
        ],
      }

    // -------------------------------------------------------------------------
    // Calendar, Booking Options, Quote, Create Booking, Check-In/Out
    // -------------------------------------------------------------------------
    case "kamra.api.availability_calendar": {
      const days = Number(params.days || 14)
      const start = String(params.start_date || today)
      const dates = Array.from({ length: days }, (_, i) => addDays(start, i))
      const roomTypes = db.roomTypes.map((rt) => {
        const total = db.rooms.filter((r) => r.room_type === rt.name && r.housekeeping_status !== "Out of Order").length
        const cells = dates.map((d) => {
          const booked = db.reservations.filter(
            (res) =>
              res.room_type === rt.name &&
              ["Confirmed", "Checked In"].includes(res.status) &&
              res.check_in_date <= d &&
              res.check_out_date > d,
          ).length
          return {
            date: d,
            available: Math.max(0, total - booked),
            rate: rt.base_price,
          }
        })
        return {
          room_type: rt.name,
          room_type_name: rt.room_type_name,
          total_rooms: total,
          cells,
        }
      })
      return { start, days, dates, room_types: roomTypes }
    }

    case "kamra.api.tape_chart": {
      const days = Number(params.days || 14)
      const start = String(params.start_date || today)
      const dates = Array.from({ length: days }, (_, i) => addDays(start, i))
      return {
        start,
        days,
        dates,
        rooms: db.rooms.map(toRoomRow),
        reservations: db.reservations
          .filter((r) => ["Confirmed", "Checked In", "Checked Out"].includes(r.status))
          .map(toReservationRow),
      }
    }

    case "kamra.api.booking_options": {
      const h = db.hotel[0]
      return {
        room_types: db.roomTypes.map((rt) => ({
          name: rt.name,
          room_type_name: rt.room_type_name,
          base_price: rt.base_price,
          adults_capacity: rt.adults_capacity,
          children_capacity: rt.children_capacity,
          max_extra_beds: rt.max_extra_beds,
        })),
        meal_plans: [
          { name: "EP", code: "EP", label: "Room Only (EP)", price_per_adult: 0, is_default: 0 },
          { name: "CP", code: "CP", label: "Breakfast Included (CP)", price_per_adult: 450, is_default: 1 },
          { name: "MAP", code: "MAP", label: "Half Board (MAP)", price_per_adult: 1100, is_default: 0 },
        ],
        rate_plans: db.ratePlans.map((rp) => ({
          name: rp.name,
          rate_plan_name: rp.rate_plan_name,
          code: rp.code,
          is_default: rp.is_default,
        })),
        companies: [
          { name: "Apex Tech Solutions Pvt Ltd", company_name: "Apex Tech Solutions Pvt Ltd", negotiated_rate_plan: "Corporate Rate" },
        ],
        travel_agents: [],
        ota_channels: ["Booking.com", "Expedia", "MakeMyTrip", "Agoda"],
        ota_commission: { "Booking.com": 15, Expedia: 18, MakeMyTrip: 15, Agoda: 15 },
        can_set_rate: true,
        experiences: db.services.map((s) => ({
          name: s.name,
          experience_name: s.service_name,
          category: s.category,
          price: s.price,
          gst_rate: s.gst_rate,
        })),
        property: {
          sell_message: h?.sell_message ?? null,
          free_cancel_days: h?.free_cancel_days ?? 2,
          cancellation_fee: h?.cancellation_fee ?? "First Night",
          no_show_charge: h?.no_show_charge ?? "First Night",
          deposit_pct: h?.deposit_pct ?? 25,
          country: h?.country ?? "India",
          pets_allowed: h?.pets_allowed ?? 1,
          pet_charge: h?.pet_charge ?? 1500,
          pet_charge_basis: h?.pet_charge_basis ?? "Per stay",
          has_levy: h?.has_levy ?? 0,
          room_levy_label: h?.room_levy_label ?? "City Levy",
          checkin_time: h?.checkin_time ?? "14:00",
          checkout_time: h?.checkout_time ?? "11:00",
        },
      }
    }

    case "kamra.api.get_quote": {
      const rt = db.roomTypes.find((r) => r.name === params.room_type) || db.roomTypes[0]
      const ci = String(params.check_in_date || today)
      const co = String(params.check_out_date || addDays(ci, 1))
      const rawNights = daysBetween(ci, co)
      const dayUse = rawNights === 0
      const nights = dayUse ? 1 : rawNights
      const rp = db.ratePlans.find((p) => p.name === params.rate_plan)
      const adj = rp ? 1 + rp.adjustment_pct / 100 : 1
      const nightlyRate = Math.round((rt?.base_price || 5000) * adj)
      const nightly = Array.from({ length: nights }, (_, i) => ({
        date: addDays(ci, i),
        rate: nightlyRate,
      }))
      const roomTotal = nightlyRate * nights
      const taxPct = db.hotel[0]?.tax_percent ?? 12
      const taxAmount = Math.round((roomTotal * taxPct) / 100)
      return {
        nights: rawNights,
        day_use: dayUse,
        nightly,
        room_total: roomTotal,
        meal_total: 0,
        rate_plan: rp?.name || "Best Available Rate",
        discount: 0,
        amount_before_tax: roomTotal,
        tax_percent: taxPct,
        tax_amount: taxAmount,
        amount_after_tax: roomTotal + taxAmount,
        advance: {
          percent: 25,
          season: null,
          amount: Math.round(((roomTotal + taxAmount) * 25) / 100),
        },
      }
    }

    case "kamra.api.available_rooms": {
      const rt = params.room_type ? String(params.room_type) : null
      return db.rooms
        .filter(
          (r) =>
            r.occupancy_status === "Vacant" &&
            r.housekeeping_status !== "Out of Order" &&
            (!rt || r.room_type === rt),
        )
        .map(toRoomRow)
    }

    case "kamra.api.create_booking":
    case "kamra.api.walk_in": {
      const isWalkIn = method === "kamra.api.walk_in"
      return mutateDb(
        (draft) => {
          const rt = draft.roomTypes.find((r) => r.name === params.room_type) || draft.roomTypes[0]
          const ci = String(params.check_in_date || today)
          const co = String(params.check_out_date || addDays(ci, 1))
          const nights = Math.max(1, daysBetween(ci, co))
          const rate = rt?.base_price || 5000
          const subtotal = rate * nights
          const total = Math.round(subtotal * 1.12)

          // Find or create guest
          let guestId = params.guest ? String(params.guest) : ""
          let guest = draft.guests.find((g) => g.name === guestId || g.id === guestId)
          if (!guest) {
            const gId = `GST-${String(draft.guests.length + 1).padStart(3, "0")}`
            guest = {
              id: gId,
              name: gId,
              full_name: String(params.guest_name || "Guest"),
              phone: params.phone ? String(params.phone) : null,
              email: null,
              nationality: "India",
              vip: 0,
              blacklisted: 0,
              stays: 1,
              last_stay: ci,
              total_spent: total,
            }
            draft.guests.unshift(guest)
          }

          let assignedRoom = params.room ? String(params.room) : null
          if (!assignedRoom) {
            const free = draft.rooms.find(
              (rm) =>
                rm.room_type === rt.name &&
                rm.occupancy_status === "Vacant" &&
                rm.housekeeping_status !== "Out of Order",
            )
            assignedRoom = free?.name ?? null
          }

          const resName = `RES-2026-${String(draft.reservations.length + 1).padStart(4, "0")}`
          const status = isWalkIn ? "Checked In" : params.waitlist ? "Waitlisted" : "Confirmed"

          const newRes: ReservationEntity = {
            id: resName,
            name: resName,
            property: draft.hotel[0]?.name || "Duple Demo Hotel",
            guest: guest.name,
            guest_name: guest.full_name,
            phone: guest.phone,
            email: guest.email,
            room_type: rt.name,
            room: assignedRoom,
            status,
            source: String(params.booked_via || (isWalkIn ? "Walk-in" : "Direct")),
            booking_type: String(params.booking_type || "Overnight"),
            check_in_date: ci,
            check_out_date: co,
            nights,
            adults: Number(params.adults || 2),
            children: Number(params.children || 0),
            rate_plan: String(params.rate_plan || "Best Available Rate"),
            meal_plan: String(params.meal_plan || "CP"),
            room_rate: rate,
            total_amount: total,
            paid_total: 0,
            balance_due: total,
            special_requests: null,
            channel: null,
            precheckin_status: isWalkIn ? "Verified" : "Not Started",
            eta: params.check_in_time ? String(params.check_in_time) : "14:00",
            etd: params.check_out_time ? String(params.check_out_time) : "11:00",
            precheckin_token: `tok_${resName.toLowerCase()}`,
            booked_by_name: params.booked_by_name ? String(params.booked_by_name) : null,
            booked_by_phone: params.booked_by_phone ? String(params.booked_by_phone) : null,
            booker_relation: params.booker_relation ? String(params.booker_relation) : null,
            contact_preference: "Guest",
            company: params.company ? String(params.company) : null,
            created_at: new Date().toISOString(),
          }
          draft.reservations.unshift(newRes)

          if (isWalkIn && assignedRoom) {
            const rm = draft.rooms.find((r) => r.name === assignedRoom)
            if (rm) rm.occupancy_status = "Occupied"
          }

          const folioName = `FOL-${String(draft.folios.length + 1).padStart(4, "0")}`
          draft.folios.unshift({
            id: folioName,
            name: folioName,
            property: newRes.property,
            reservation: resName,
            guest: guest.name,
            guest_name: guest.full_name,
            room: assignedRoom,
            status: "Open",
            charges: [
              {
                id: `CHG-${Date.now()}`,
                name: `CHG-${Date.now()}`,
                date: ci,
                code: "ROOM",
                description: `Room Accommodation (${rt.name}) × ${nights} nights`,
                qty: nights,
                rate,
                tax_amount: total - subtotal,
                amount: total,
                voided: 0,
              },
            ],
            total_charges: total,
            total_payments: 0,
            balance: total,
          })

          return {
            reservation: resName,
            room: assignedRoom,
            amount_after_tax: total,
            status,
          }
        },
        { doctype: "Reservation", is_new: true },
      )
    }

    case "kamra.api.check_in": {
      const resName = String(params.reservation || "")
      return mutateDb(
        (draft) => {
          const res = draft.reservations.find((r) => r.name === resName)
          if (!res) throw Object.assign(new Error("Reservation not found"), { status: 404 })
          const roomName = params.room ? String(params.room) : res.room
          if (roomName) {
            res.room = roomName
            const rm = draft.rooms.find((r) => r.name === roomName || r.room_number === roomName)
            if (rm) {
              rm.occupancy_status = "Occupied"
              res.room = rm.name
            }
          }
          res.status = "Checked In"
          res.precheckin_status = "Verified"
          const folio = draft.folios.find((f) => f.reservation === res.name)
          if (folio && res.room) folio.room = res.room
          return { ok: true, reservation: res.name, room: res.room, status: res.status }
        },
        { doctype: "Reservation", name: resName },
      )
    }

    case "kamra.api.checkout_context": {
      const resName = String(params.reservation || "")
      const res = db.reservations.find((r) => r.name === resName)
      const folio = db.folios.find((f) => f.reservation === resName)
      return {
        reservation: res ? toReservationRow(res) : null,
        folio: folio?.name || null,
        balance: folio?.balance ?? res?.balance_due ?? 0,
        can_checkout: true,
        open_orders: [],
      }
    }

    case "kamra.api.check_out": {
      const resName = String(params.reservation || "")
      return mutateDb(
        (draft) => {
          const res = draft.reservations.find((r) => r.name === resName)
          if (!res) throw Object.assign(new Error("Reservation not found"), { status: 404 })
          res.status = "Checked Out"
          res.balance_due = 0
          if (res.room) {
            const rm = draft.rooms.find((r) => r.name === res.room)
            if (rm) {
              rm.occupancy_status = "Vacant"
              rm.housekeeping_status = "Dirty"
              const hkId = `HK-${String(draft.housekeepingTasks.length + 1).padStart(3, "0")}`
              const task: HousekeepingTaskEntity = {
                id: hkId,
                name: hkId,
                property: rm.property,
                room: rm.name,
                room_number: rm.room_number,
                floor: rm.floor,
                task_type: "Checkout Clean",
                priority: "High",
                status: "Pending",
                assigned_to: null,
                assigned_name: null,
                notes: `Checkout clean after ${res.guest_name}`,
                created_at: new Date().toISOString(),
              }
              draft.housekeepingTasks.unshift(task)
            }
          }
          const folio = draft.folios.find((f) => f.reservation === res.name)
          if (folio) {
            folio.status = "Settled"
            folio.balance = 0
          }
          return { ok: true, reservation: res.name, status: res.status }
        },
        { doctype: "Reservation", name: resName },
      )
    }

    case "kamra.api.cancel_reservation": {
      const resName = String(params.reservation || "")
      return mutateDb(
        (draft) => {
          const res = draft.reservations.find((r) => r.name === resName)
          if (!res) throw Object.assign(new Error("Reservation not found"), { status: 404 })
          res.status = "Cancelled"
          if (res.room) {
            const rm = draft.rooms.find((r) => r.name === res.room)
            if (rm && rm.occupancy_status === "Occupied") {
              rm.occupancy_status = "Vacant"
            }
          }
          return { ok: true, reservation: res.name, status: "Cancelled" }
        },
        { doctype: "Reservation", name: resName },
      )
    }

    case "kamra.api.cancellation_preview": {
      const resName = String(params.reservation || "")
      const res = db.reservations.find((r) => r.name === resName)
      return {
        free_now: true,
        fee_amount: 0,
        fee_basis: "None",
        paid_total: res?.paid_total ?? 0,
        refund_amount: res?.paid_total ?? 0,
      }
    }

    case "kamra.api.move_reservation": {
      const resName = String(params.reservation || "")
      const toRoom = String(params.to_room || params.room || "")
      return mutateDb(
        (draft) => {
          const res = draft.reservations.find((r) => r.name === resName)
          if (!res) throw Object.assign(new Error("Reservation not found"), { status: 404 })
          if (res.room) {
            const oldRm = draft.rooms.find((r) => r.name === res.room)
            if (oldRm && res.status === "Checked In") {
              oldRm.occupancy_status = "Vacant"
              oldRm.housekeeping_status = "Dirty"
            }
          }
          const newRm = draft.rooms.find((r) => r.name === toRoom || r.room_number === toRoom)
          if (newRm) {
            res.room = newRm.name
            res.room_type = newRm.room_type
            if (res.status === "Checked In") newRm.occupancy_status = "Occupied"
          }
          return { ok: true, room: res.room }
        },
        { doctype: "Reservation", name: resName },
      )
    }

    case "kamra.api.movable_rooms": {
      return db.rooms
        .filter((r) => r.occupancy_status === "Vacant" && r.housekeeping_status !== "Out of Order")
        .map(toRoomRow)
    }

    case "kamra.api.amend_stay": {
      const resName = String(params.reservation || "")
      return mutateDb(
        (draft) => {
          const res = draft.reservations.find((r) => r.name === resName)
          if (!res) throw Object.assign(new Error("Reservation not found"), { status: 404 })
          if (params.check_in_date) res.check_in_date = String(params.check_in_date)
          if (params.check_out_date) res.check_out_date = String(params.check_out_date)
          if (params.adults) res.adults = Number(params.adults)
          if (params.children !== undefined) res.children = Number(params.children)
          res.nights = Math.max(1, daysBetween(res.check_in_date, res.check_out_date))
          res.total_amount = Math.round(res.room_rate * res.nights * 1.12)
          res.balance_due = Math.max(0, res.total_amount - res.paid_total)
          return { ok: true, reservation: res.name }
        },
        { doctype: "Reservation", name: resName },
      )
    }

    case "kamra.api.find_reservations": {
      const q = String(params.q || "").trim().toLowerCase()
      const status = params.status ? String(params.status) : null
      return db.reservations
        .filter((r) => {
          if (status && r.status !== status) return false
          if (!q) return true
          return (
            r.name.toLowerCase().includes(q) ||
            r.guest_name.toLowerCase().includes(q) ||
            (r.room || "").toLowerCase().includes(q)
          )
        })
        .map(toReservationRow)
    }

    case "kamra.api.reservation_detail": {
      const resName = String(params.reservation || params.name || "")
      const res = db.reservations.find((r) => r.name === resName)
      if (!res) throw Object.assign(new Error("Reservation not found"), { status: 404 })
      const guest = db.guests.find((g) => g.name === res.guest)
      const folio = db.folios.find((f) => f.reservation === res.name)
      return {
        ...res,
        guest_doc: guest || null,
        folio: folio || null,
      }
    }

    // -------------------------------------------------------------------------
    // Rooms & Housekeeping
    // -------------------------------------------------------------------------
    case "kamra.api.room_board":
    case "kamra.rooms.rooms_board": {
      return {
        can_supervise: true,
        rooms: db.rooms.map((rm) => {
          const activeStay = db.reservations.find(
            (res) => res.room === rm.name && res.status === "Checked In",
          )
          const openTask = db.housekeepingTasks.find(
            (t) => t.room === rm.name && ["Pending", "In Progress"].includes(t.status),
          )
          return {
            ...toRoomRow(rm),
            accessible: rm.accessible,
            notes: rm.notes,
            stay: activeStay ? toReservationRow(activeStay) : null,
            task: openTask
              ? {
                  name: openTask.name,
                  type: openTask.task_type,
                  status: openTask.status,
                  assigned_to: openTask.assigned_to,
                  assigned_name: openTask.assigned_name,
                  priority: openTask.priority,
                }
              : null,
          }
        }),
        floors: db.floors,
        room_types: db.roomTypes,
      }
    }

    case "kamra.rooms.room_detail": {
      const roomName = String(params.room || params.name || "")
      const rm = db.rooms.find((r) => r.name === roomName || r.room_number === roomName)
      if (!rm) throw Object.assign(new Error("Room not found"), { status: 404 })
      const stay = db.reservations.find((r) => r.room === rm.name && r.status === "Checked In")
      const tasks = db.housekeepingTasks.filter((t) => t.room === rm.name)
      return {
        room: rm,
        stay: stay || null,
        tasks,
      }
    }

    case "kamra.api.set_housekeeping_status": {
      const roomName = String(params.room || "")
      const status = String(params.status || "Clean") as RoomEntity["housekeeping_status"]
      return mutateDb(
        (draft) => {
          const rm = draft.rooms.find((r) => r.name === roomName || r.room_number === roomName)
          if (!rm) throw Object.assign(new Error("Room not found"), { status: 404 })
          rm.housekeeping_status = status
          return { ok: true, room: rm.name, housekeeping_status: rm.housekeeping_status }
        },
        { doctype: "Room", name: roomName },
      )
    }

    case "kamra.api.create_room_block": {
      const roomName = String(params.room || "")
      return mutateDb(
        (draft) => {
          const rm = draft.rooms.find((r) => r.name === roomName)
          if (rm) {
            rm.housekeeping_status = "Out of Order"
            rm.block = {
              reason: String(params.reason || "Maintenance"),
              to_date: String(params.to_date || addDays(today, 2)),
            }
          }
          return { ok: true }
        },
        { doctype: "Room", name: roomName },
      )
    }

    case "kamra.api.release_room_block": {
      const roomName = String(params.room || "")
      return mutateDb(
        (draft) => {
          const rm = draft.rooms.find((r) => r.name === roomName)
          if (rm) {
            rm.block = null
            if (rm.housekeeping_status === "Out of Order") rm.housekeeping_status = "Dirty"
          }
          return { ok: true }
        },
        { doctype: "Room", name: roomName },
      )
    }

    case "kamra.api.hk_queue":
      return db.housekeepingTasks

    case "kamra.api.hk_staff":
      return db.staff
        .filter((s) => s.department === "Housekeeping" || s.roles.includes("Housekeeping"))
        .map((s) => ({
          user: s.user,
          name: s.user,
          full_name: s.full_name,
          status: s.status,
        }))

    case "kamra.api.hk_assign_task": {
      const taskName = String(params.task || params.name || "")
      const assignee = String(params.user || params.assigned_to || "")
      return mutateDb(
        (draft) => {
          const t = draft.housekeepingTasks.find((x) => x.name === taskName || x.id === taskName)
          if (t) {
            const emp = draft.staff.find((s) => s.user === assignee || s.email === assignee)
            t.assigned_to = assignee || null
            t.assigned_name = emp?.full_name || assignee || null
          }
          return { ok: true }
        },
        { doctype: "Housekeeping Task", name: taskName },
      )
    }

    case "kamra.api.hk_update_task":
    case "kamra.api.hk_accept_task":
    case "kamra.api.hk_claim_task":
    case "kamra.api.hk_reject_task": {
      const taskName = String(params.task || params.name || "")
      return mutateDb(
        (draft) => {
          const t = draft.housekeepingTasks.find((x) => x.name === taskName || x.id === taskName)
          if (t) {
            if (method === "kamra.api.hk_accept_task") t.status = "In Progress"
            else if (method === "kamra.api.hk_reject_task") t.status = "Rejected"
            else if (params.status) t.status = String(params.status) as HousekeepingTaskEntity["status"]
            if (t.status === "Completed" || t.status === "Verified") {
              t.completed_at = new Date().toISOString()
              const rm = draft.rooms.find((r) => r.name === t.room)
              if (rm) rm.housekeeping_status = t.status === "Verified" ? "Inspected" : "Clean"
            }
          }
          return { ok: true }
        },
        { doctype: "Housekeeping Task", name: taskName },
      )
    }

    // -------------------------------------------------------------------------
    // Guests
    // -------------------------------------------------------------------------
    case "kamra.api.guest_search": {
      const q = String(params.q || "").trim().toLowerCase()
      return db.guests
        .filter(
          (g) =>
            !q ||
            g.full_name.toLowerCase().includes(q) ||
            (g.phone || "").toLowerCase().includes(q) ||
            (g.email || "").toLowerCase().includes(q),
        )
        .slice(0, 20)
    }

    case "kamra.api.guests_with_stats": {
      const q = String(params.q || "").trim().toLowerCase()
      return db.guests.filter(
        (g) =>
          !q ||
          g.full_name.toLowerCase().includes(q) ||
          (g.phone || "").toLowerCase().includes(q) ||
          (g.email || "").toLowerCase().includes(q),
      )
    }

    case "kamra.api.guest_journey": {
      const guestName = String(params.guest || params.name || "")
      const guest = db.guests.find((g) => g.name === guestName || g.id === guestName)
      if (!guest) throw Object.assign(new Error("Guest not found"), { status: 404 })
      const stays = db.reservations.filter((r) => r.guest === guest.name)
      const folios = db.folios.filter((f) => f.guest === guest.name)
      return {
        guest,
        stays,
        folios,
        orders: db.restaurantOrders.filter((o) => o.guest_name === guest.full_name),
      }
    }

    case "kamra.api.guest_alert": {
      const g = db.guests.find(
        (x) =>
          (params.guest && x.name === params.guest) ||
          (params.phone && x.phone === params.phone),
      )
      return {
        guest: g?.name ?? null,
        full_name: g?.full_name ?? null,
        blacklisted: g?.blacklisted ?? 0,
        blacklist_reason: g?.blacklist_reason ?? null,
        can_override: 1,
      }
    }

    case "kamra.api.set_guest_blacklist": {
      const gName = String(params.guest || "")
      return mutateDb(
        (draft) => {
          const g = draft.guests.find((x) => x.name === gName)
          if (g) {
            g.blacklisted = params.blacklisted ? 1 : 0
            g.blacklist_reason = params.blacklisted ? String(params.reason || "") : null
          }
          return {
            guest: gName,
            blacklisted: g?.blacklisted ?? 0,
            blacklist_reason: g?.blacklist_reason ?? null,
          }
        },
        { doctype: "Guest", name: gName },
      )
    }

    // -------------------------------------------------------------------------
    // Finance, Folios, Payments, Invoices
    // -------------------------------------------------------------------------
    case "kamra.api.open_guest_bills":
      return db.folios.filter((f) => f.status === "Open")

    case "kamra.api.get_folio": {
      const folioName = String(params.folio || params.name || "")
      const f = db.folios.find((x) => x.name === folioName || x.reservation === folioName)
      if (!f) throw Object.assign(new Error("Folio not found"), { status: 404 })
      const pays = db.payments.filter((p) => p.folio === f.name)
      return { ...f, payments: pays }
    }

    case "kamra.api.reservation_folios": {
      const resName = String(params.reservation || "")
      return db.folios.filter((f) => f.reservation === resName)
    }

    case "kamra.api.add_folio_charge": {
      const folioName = String(params.folio || "")
      return mutateDb(
        (draft) => {
          const f = draft.folios.find((x) => x.name === folioName)
          if (!f) throw Object.assign(new Error("Folio not found"), { status: 404 })
          const qty = Number(params.qty || 1)
          const rate = Number(params.rate || params.amount || 0)
          const amount = qty * rate
          f.charges.push({
            id: `CHG-${Date.now()}`,
            name: `CHG-${Date.now()}`,
            date: today,
            code: String(params.code || "MISC"),
            description: String(params.description || "Misc Charge"),
            qty,
            rate,
            tax_amount: 0,
            amount,
            voided: 0,
          })
          f.total_charges += amount
          f.balance = Math.max(0, f.total_charges - f.total_payments)
          return f
        },
        { doctype: "Folio", name: folioName },
      )
    }

    case "kamra.api.add_folio_payment":
    case "kamra.api.add_folio_payments": {
      const folioName = String(params.folio || "")
      return mutateDb(
        (draft) => {
          const f = draft.folios.find((x) => x.name === folioName)
          if (!f) throw Object.assign(new Error("Folio not found"), { status: 404 })
          const amount = Number(params.amount || 0)
          const payId = `PAY-${String(draft.payments.length + 1).padStart(4, "0")}`
          const p: PaymentEntity = {
            id: payId,
            name: payId,
            property: f.property,
            folio: f.name,
            reservation: f.reservation,
            guest: f.guest,
            guest_name: f.guest_name,
            amount,
            mode: (String(params.mode || "Card") as PaymentEntity["mode"]),
            reference: params.reference ? String(params.reference) : `REF${Date.now().toString().slice(-6)}`,
            status: "Completed",
            date: today,
            received_by: "System Administrator",
          }
          draft.payments.unshift(p)
          f.total_payments += amount
          f.balance = Math.max(0, f.total_charges - f.total_payments)
          const res = draft.reservations.find((r) => r.name === f.reservation)
          if (res) {
            res.paid_total += amount
            res.balance_due = Math.max(0, res.total_amount - res.paid_total)
          }
          return { ok: true, payment: p, folio: f }
        },
        { doctype: "Folio", name: folioName },
      )
    }

    case "kamra.api.find_invoices":
      return db.invoices

    case "kamra.receivables.guests_owing":
      return db.folios
        .filter((f) => f.balance > 0)
        .map((f) => {
          const res = db.reservations.find((r) => r.name === f.reservation)
          return {
            folio: f.name,
            guest_name: f.guest_name,
            balance: f.balance,
            reservation: f.reservation,
            status: res?.status || "Checked In",
            check_in_date: res?.check_in_date || today,
            check_out_date: res?.check_out_date || today,
          }
        })

    case "kamra.booking_requests.booking_requests": {
      const pending = db.enquiries.filter((e) => e.status === "Pending")
      return {
        holds_inventory: false,
        count: pending.length,
        requests: pending.map((e) => ({
          name: e.name,
          guest_name: e.guest_name,
          room_type: e.room_type,
          room_type_name: e.room_type,
          check_in_date: e.check_in_date,
          check_out_date: e.check_out_date,
          nights: Math.max(1, daysBetween(e.check_in_date, e.check_out_date)),
          adults: e.adults,
          children: e.children,
          source: "Direct",
          channel: null,
          amount_after_tax: 12500,
          special_requests: e.notes ?? null,
          rooms_free: 4,
          can_accept: true,
          blocker: null,
        })),
      }
    }

    case "kamra.booking_requests.accept_booking_request":
    case "kamra.booking_requests.decline_booking_request": {
      const name = String(params.reservation || "")
      return mutateDb((draft) => {
        const enq = draft.enquiries.find((e) => e.name === name)
        if (enq) {
          enq.status = method.includes("accept") ? "Accepted" : "Declined"
        }
        return { reservation: name, status: enq?.status || "Accepted", room: null, notified: [] }
      })
    }

    case "kamra.payables.vendor_bills": {
      const bills = db.expenses.map((e) => {
        const outstanding = Math.max(0, e.amount - e.paid_amount)
        return {
          name: e.name,
          vendor: e.vendor,
          vendor_name: e.vendor,
          bill_number: e.id,
          bill_date: e.date,
          due_date: e.due_date,
          expense_category: e.category,
          description: e.description,
          amount: Math.round(e.amount / 1.18),
          tax_rate: 18,
          tax_amount: e.amount - Math.round(e.amount / 1.18),
          total: e.amount,
          paid: e.paid_amount,
          outstanding,
          status: e.status === "Pending" ? "Awaiting Approval" : e.status,
          days_overdue: 0,
        }
      })
      return { bills }
    }

    case "kamra.payables.vendors": {
      const sup = ((db.suppliers as { id: string; name: string; supplier_name: string; category: string; phone: string; email: string }[] | undefined) || [])
      const vendors = sup.map((s) => {
        const openBills = db.expenses.filter((e) => e.vendor === s.supplier_name && e.amount > e.paid_amount)
        const balance = openBills.reduce((sum, e) => sum + (e.amount - e.paid_amount), 0)
        return {
          name: s.name,
          vendor_name: s.supplier_name,
          expense_category: s.category,
          payment_terms_days: 15,
          phone: s.phone,
          email: s.email,
          disabled: 0,
          balance,
          overdue: 0,
          open_bills: openBills.length,
        }
      })
      return {
        vendors,
        categories: ["F&B Supplies", "Housekeeping", "Engineering", "Beverages", "Guest Supplies", "Utilities", "IT & Telecom"],
      }
    }

    case "kamra.payables.payables_aging": {
      const bal = db.expenses.reduce((s, e) => s + Math.max(0, e.amount - e.paid_amount), 0)
      return {
        totals: {
          not_due: bal,
          d1_30: 0,
          d31_60: 0,
          d61_90: 0,
          d90p: 0,
          overdue: 0,
          balance: bal,
        },
      }
    }

    // -------------------------------------------------------------------------
    // POS, Kitchen & Menu
    // -------------------------------------------------------------------------
    case "kamra.pos.outlets":
      return [
        { name: "The Courtyard", outlet_name: "The Courtyard", type: "Restaurant", tables: 12 },
        { name: "In-Room Dining", outlet_name: "In-Room Dining", type: "Room Service", tables: 0 },
      ]

    case "kamra.pos.pos_menu": {
      const categories = db.menuCategories.map((c) => ({
        category: c.category_name,
        items: db.menuItems
          .filter((it) => it.category === c.category_name)
          .map((it) => ({
            name: it.name,
            item_name: it.item_name,
            price: it.price,
            is_veg: it.food_type === "Veg" ? 1 : 0,
            category: it.category,
            available: it.available,
            group_ids: [],
          })),
      }))
      return { categories, modifier_groups: [] }
    }

    case "kamra.settings.menu_masters":
      return {
        categories: db.menuCategories,
        items: db.menuItems,
        prep_stations: ["Hot Kitchen", "Tandoor", "Cold Pantry", "Bar"],
        courses: ["Starters", "Mains", "Breads & Rice", "Continental", "Desserts", "Beverages"],
      }

    case "kamra.pos.table_map": {
      const tableList = ((db.restaurantTables as { table: string; seats: number; area: string }[] | undefined) ||
        ["T-01", "T-02", "T-03", "T-04", "T-05", "T-06", "T-07", "T-08"].map((table) => ({ table, seats: 4, area: "Main Hall" })))
      const tables = tableList.map((tbl) => {
        const active = db.restaurantOrders.filter(
          (o) => o.table_number === tbl.table && o.status !== "Settled" && o.status !== "Cancelled",
        )
        return {
          table: tbl.table,
          seats: tbl.seats,
          area: tbl.area,
          state: active.length ? "fired" : "vacant",
          bills: active.length,
          order_total: active.reduce((s, o) => s + o.total_amount, 0),
          orders: active.map((o) => ({
            order: o.name,
            label: o.name,
            order_total: o.total_amount,
            state: "fired" as const,
          })),
        }
      })
      return { tables }
    }

    case "kamra.pos.open_orders":
      return db.restaurantOrders.filter((o) => o.status !== "Settled" && o.status !== "Cancelled")

    case "kamra.pos.recent_orders":
    case "kamra.pos.orders_list":
      return db.restaurantOrders

    case "kamra.pos.kitchen_queue":
      return db.restaurantOrders
        .filter((o) => ["Open", "Kitchen", "Ready"].includes(o.status))
        .map((o, i) => ({
          name: o.name,
          outlet_name: o.outlet,
          room_no: o.room || "",
          table_no: o.table_number,
          creation: o.created_at,
          notes: null,
          allergy_note: null,
          kot_no: 101 + i,
          order_type: o.order_type,
          guests: 2,
          captain: o.waiter,
          served_by: o.waiter,
          order_total: o.total_amount,
          accepted_at: o.status === "Kitchen" || o.status === "Ready" ? o.created_at : null,
          held_courses: [],
          items: o.items.map((it, idx) => ({
            name: `${o.name}-${idx}`,
            item_name: it.item_name,
            qty: it.qty,
            instructions: null,
            modifiers: [],
            kot_status: it.status || "Preparing",
            state: o.status === "Ready" || it.status === "Ready" ? "done" : "cooking",
            course: "Main",
            is_veg: 1,
            is_alcohol: 0,
            prep_station: "Kitchen",
            allergens: null,
            allergy_hits: [],
            fired_at: o.created_at,
            started_at: o.created_at,
            prepared_at: o.status === "Ready" ? o.created_at : null,
            void_reason: null,
          })),
        }))

    case "kamra.pos.waiters":
      return ["Deepak Joshi", "Vikram Singh", "Anjali Verma"]

    case "kamra.pos.outlet_waiters":
      return {
        waiters: [
          { name: "Deepak Joshi", active: 1 },
          { name: "Vikram Singh", active: 1 },
          { name: "Anjali Verma", active: 1 },
        ],
      }

    case "kamra.pos.in_house_rooms":
      return db.reservations
        .filter((r) => r.status === "Checked In" && r.room)
        .map((r) => ({ room: r.room, reservation: r.name, guest_name: r.guest_name }))

    case "kamra.pos.outlet_dashboard": {
      const outletName = String(params.outlet || "The Courtyard")
      const orders = db.restaurantOrders.filter((o) => !params.outlet || o.outlet === outletName || outletName === "The Courtyard")
      const settled = orders.filter((o) => o.status === "Settled")
      const openBills = orders.filter((o) => o.status !== "Settled" && o.status !== "Cancelled")
      const grossSales = orders.reduce((s, o) => s + o.total_amount, 0)
      const byTypeMap: Record<string, { bills: number; total: number }> = {}
      for (const o of orders) {
        const t = o.order_type || "Dine In"
        byTypeMap[t] = byTypeMap[t] || { bills: 0, total: 0 }
        byTypeMap[t].bills += 1
        byTypeMap[t].total += o.total_amount
      }
      const itemMap: Record<string, { qty: number; amount: number }> = {}
      for (const o of orders) {
        for (const it of o.items) {
          itemMap[it.item_name] = itemMap[it.item_name] || { qty: 0, amount: 0 }
          itemMap[it.item_name].qty += it.qty
          itemMap[it.item_name].amount += it.amount
        }
      }
      return {
        outlet: outletName,
        date: String(params.date || today),
        gross_sales: grossSales,
        bills: orders.length,
        covers: orders.length * 2,
        avg_bill: orders.length ? Math.round(grossSales / orders.length) : 0,
        by_order_type: Object.entries(byTypeMap).map(([label, v]) => ({ label, ...v })),
        by_tender: [
          { label: "UPI", bills: Math.ceil(settled.length / 2), total: Math.round(grossSales * 0.4) },
          { label: "Credit Card", bills: Math.floor(settled.length / 2), total: Math.round(grossSales * 0.35) },
          { label: "Room Charge", bills: openBills.length, total: Math.round(grossSales * 0.25) },
        ],
        refunds: { count: 0, amount: 0 },
        net_sales: grossSales,
        open_bills: openBills.map((o, i) => ({
          name: o.name,
          label: o.table_number || o.room || o.name,
          status: o.status,
          order_type: o.order_type,
          order_total: o.total_amount,
          kot_no: 101 + i,
          creation: o.created_at,
        })),
        nc: { count: 0, value: 0, bills: [] },
        voids: [],
        cancellations: [],
        top_items: Object.entries(itemMap)
          .map(([item_name, v]) => ({ item_name, ...v }))
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 6),
        avg_fire_to_ready_mins: 14,
      }
    }

    case "kamra.pos.create_order": {
      return mutateDb((draft) => {
        const ordId = `ORD-${String(draft.restaurantOrders.length + 1).padStart(3, "0")}`
        const items = Array.isArray(params.items) ? params.items : []
        const subtotal = items.reduce((s: number, it: { amount?: number }) => s + Number(it.amount || 0), 0)
        const tax = Math.round(subtotal * 0.05)
        const order = {
          id: ordId,
          name: ordId,
          property: draft.hotel[0]?.name || "Duple Demo Hotel",
          outlet: String(params.outlet || "The Courtyard"),
          order_type: (String(params.order_type || "Dine In") as "Dine In" | "Room Service" | "Takeaway"),
          table_number: params.table_number ? String(params.table_number) : null,
          room: params.room ? String(params.room) : null,
          reservation: params.reservation ? String(params.reservation) : null,
          guest_name: params.guest_name ? String(params.guest_name) : "Walk-in Guest",
          waiter: "Deepak Joshi",
          status: "Kitchen" as const,
          payment_mode: null,
          subtotal,
          tax_amount: tax,
          discount_amount: 0,
          total_amount: subtotal + tax,
          items,
          created_at: new Date().toISOString(),
        }
        draft.restaurantOrders.unshift(order)
        return order
      })
    }

    case "kamra.pos.pay_order": {
      const ordName = String(params.order || params.name || "")
      return mutateDb((draft) => {
        const o = draft.restaurantOrders.find((x) => x.name === ordName)
        if (o) {
          o.status = "Settled"
          o.payment_mode = String(params.payment_mode || "Card")
        }
        return { ok: true, order: o }
      })
    }

    // -------------------------------------------------------------------------
    // Rates & Reports
    // -------------------------------------------------------------------------
    case "kamra.rates.rate_calendar": {
      const days = Number(params.days || 14)
      const start = String(params.from_date || params.start_date || today)
      const dates = Array.from({ length: days }, (_, i) => addDays(start, i))
      return {
        from: start,
        days,
        tax_inclusive: false,
        levy_inclusive: false,
        room_types: db.roomTypes.map((rt) => ({
          room_type: rt.name,
          code: rt.code,
          name: rt.room_type_name,
          base_price: rt.base_price,
          nights: dates.map((d) => ({
            date: d,
            rate: rt.base_price,
            restrictions: [],
          })),
        })),
      }
    }

    case "kamra.rates.rate_options":
      return { rate_plans: db.ratePlans, room_types: db.roomTypes }

    case "kamra.reports.manager_flash": {
      const m = calcDashboardMetrics(db)
      return {
        date: m.today,
        total_rooms: m.totalRooms,
        occupied_rooms: m.occupiedRooms,
        occupancy_pct: m.occPct,
        adr: m.adr,
        revpar: m.revpar,
        room_revenue: m.revenueToday,
        fnb_revenue: db.restaurantOrders.reduce((s, o) => s + o.total_amount, 0),
        collections: m.collectionsToday,
        outstanding: m.outstanding,
      }
    }

    case "kamra.reports.budget_vs_actual": {
      const m = calcDashboardMetrics(db)
      return {
        period: String(params.period || today.slice(0, 7)),
        days_elapsed: 2,
        total_days: 31,
        has_budget: true,
        rows: [
          { metric: "Occupancy %", key: "occupancy_pct", actual: m.occPct, target: 70, variance: m.occPct - 70, attainment: Math.round((m.occPct / 70) * 100) },
          { metric: "Room Revenue", key: "room_revenue", actual: m.revenueToday * 2, target: 250000, variance: m.revenueToday * 2 - 250000, attainment: Math.round(((m.revenueToday * 2) / 250000) * 100) },
          { metric: "ADR", key: "adr", actual: m.adr, target: 7500, variance: m.adr - 7500, attainment: Math.round((m.adr / 7500) * 100) },
        ],
      }
    }

    case "kamra.reports.contribution": {
      const byMap: Record<string, { bookings: number; room_nights: number; revenue: number }> = {}
      let total = 0
      for (const r of db.reservations) {
        if (r.status === "Cancelled" || r.status === "No Show") continue
        const key = r.source || "Direct"
        byMap[key] = byMap[key] || { bookings: 0, room_nights: 0, revenue: 0 }
        byMap[key].bookings += 1
        byMap[key].room_nights += r.nights
        byMap[key].revenue += r.total_amount
        total += r.total_amount
      }
      return {
        by: String(params.by || "source"),
        total,
        rows: Object.entries(byMap).map(([label, v]) => ({
          label,
          ...v,
          commission: ["Direct", "Corporate", "Walk-in"].includes(label) ? 0 : Math.round(v.revenue * 0.15),
          share: total ? Math.round((v.revenue / total) * 100) : 0,
        })),
      }
    }

    // -------------------------------------------------------------------------
    // Staff, Settings, Notifications, Cashier
    // -------------------------------------------------------------------------
    case "kamra.staff.list_staff":
      return db.staff.map((s) => ({
        ...s,
        job_title: s.job_role,
        properties: null,
        editable: true,
        is_self: false,
        pin: "set",
      }))

    case "kamra.staff.staff_roles":
      return db.roles

    case "kamra.staff.save_staff": {
      return mutateDb((draft) => {
        const email = String(params.email || params.user || "")
        const idx = draft.staff.findIndex((s) => s.email === email || s.name === params.name)
        if (idx >= 0) {
          draft.staff[idx] = { ...draft.staff[idx], ...params } as typeof draft.staff[number]
          return { ok: true, staff: draft.staff[idx] }
        }
        const id = `EMP-${String(draft.staff.length + 1).padStart(3, "0")}`
        const rec = {
          id,
          name: email || id,
          user: email || id,
          full_name: String(params.full_name || "New Staff"),
          email,
          phone: String(params.phone || ""),
          department: String(params.department || "Front Office"),
          job_role: String(params.job_role || "Associate"),
          roles: Array.isArray(params.roles) ? (params.roles as string[]) : ["Front Desk"],
          status: "Active" as const,
          enabled: 1 as const,
          joined_on: today,
        }
        draft.staff.unshift(rec)
        return { ok: true, staff: rec }
      })
    }

    case "kamra.settings.settings_schema": {
      const h = db.hotel[0]
      return {
        modules: [
          {
            id: "general",
            title: "Property & General",
            description: "Check-in/out times, tax, and currency settings.",
            group: "organisation",
            toggle: false,
            enabled: true,
            editors: ["System Administrator", "Hotel Admin"],
            can_edit: true,
            related: [{ label: "Rooms", to: "/rooms" }],
            sections: [
              {
                id: "core",
                title: "Core",
                description: "Basic property configuration.",
                settings: [
                  { key: "property_name", label: "Property Name", type: "text", default: h?.property_name, hint: "Displayed on folios and booking engine", store: "property" },
                  { key: "checkin_time", label: "Check-in Time", type: "time", default: h?.checkin_time || "14:00", hint: "Standard arrival time", store: "property" },
                  { key: "checkout_time", label: "Check-out Time", type: "time", default: h?.checkout_time || "11:00", hint: "Standard departure time", store: "property" },
                ],
              },
            ],
            values: db.hotelSettings.find((s) => s.module === "general")?.values || {},
          },
        ],
        enabled_modules: h?.enabled_modules || [],
        is_admin: true,
        is_it_admin: true,
      }
    }

    case "kamra.settings.save_settings": {
      return mutateDb((draft) => {
        const mod = String(params.module || "general")
        const changes = (params.changes || {}) as Record<string, unknown>
        let entry = draft.hotelSettings.find((s) => s.module === mod)
        if (!entry) {
          entry = { id: `SET-${Date.now()}`, property: draft.hotel[0]?.name || "Duple Demo Hotel", module: mod, values: {} }
          draft.hotelSettings.push(entry)
        }
        entry.values = { ...entry.values, ...changes }
        return { ok: true, values: entry.values }
      })
    }

    case "kamra.notifications.bell": {
      const unread = db.notifications.filter((n) => n.read === 0).length
      return {
        modules: ["front-desk", "housekeeping", "finance", "fnb", "revenue"],
        unread,
        items: db.notifications.map((n, i) => ({
          name: n.name,
          module: i === 1 ? "housekeeping" : "front-desk",
          subject: `${n.title}: ${n.message}`,
          route: n.route ?? null,
          age: (i + 1) * 900,
        })),
      }
    }

    case "kamra.notifications.mark_read": {
      return mutateDb((draft) => {
        for (const n of draft.notifications) n.read = 1
        return { ok: true }
      })
    }

    // -------------------------------------------------------------------------
    // Operations, Guest Requests & Service Tickets
    // -------------------------------------------------------------------------
    case "kamra.tickets.tickets_search": {
      const list = ((db.guestRequests as Record<string, unknown>[] | undefined) || []).map((t) => ({
        ...t,
        events: Array.isArray(t.events) ? t.events : [],
      })) as unknown as {
        name: string
        subject: string
        category: string
        priority: string
        status: string
        source: string
        room: string | null
        guest_name: string | null
        due_by: string
        breached: 0 | 1
        overdue: boolean
        creation: string
        assigned_to_user: string | null
        assigned_to_name: string | null
        resolved_by: string | null
        resolved_by_name: string | null
        age_hours: number
        minutes_left: number | null
        reopened_count?: number
      }[]
      const session = await authService.whoami()
      const isOpen = (s: string) => s === "Open" || s === "In Progress"
      const counts = {
        open: list.filter((t) => isOpen(t.status)).length,
        mine: list.filter((t) => isOpen(t.status) && t.assigned_to_user === session.user).length,
        unassigned: list.filter((t) => isOpen(t.status) && !t.assigned_to_user).length,
        overdue: list.filter((t) => isOpen(t.status) && t.overdue).length,
        resolved: list.filter((t) => !isOpen(t.status)).length,
        all: list.length,
      }
      const view = String(params.view || "open")
      const cat = params.category ? String(params.category) : ""
      const prio = params.priority ? String(params.priority) : ""
      const q = String(params.q || "").trim().toLowerCase()
      const filtered = list.filter((t) => {
        if (view === "open" && !isOpen(t.status)) return false
        if (view === "mine" && (!isOpen(t.status) || t.assigned_to_user !== session.user)) return false
        if (view === "unassigned" && (!isOpen(t.status) || t.assigned_to_user)) return false
        if (view === "overdue" && (!isOpen(t.status) || !t.overdue)) return false
        if (view === "resolved" && isOpen(t.status)) return false
        if (cat && t.category !== cat) return false
        if (prio && t.priority !== prio) return false
        if (q) {
          const hay = `${t.name} ${t.subject} ${t.room || ""} ${t.guest_name || ""}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      return { tickets: filtered, counts }
    }

    case "kamra.tickets.ticket_assignees":
      return db.staff.map((s) => ({ user: s.user, name: s.full_name }))

    case "kamra.tickets.ticket_detail": {
      const id = String(params.ticket || "")
      const list = (db.guestRequests as Record<string, unknown>[] | undefined) || []
      const found = list.find((t) => t.name === id || t.id === id)
      if (!found) throw Object.assign(new Error("Ticket not found"), { status: 404 })
      return {
        description: null,
        resolution_note: null,
        assigned_by_name: null,
        assigned_at: null,
        first_response_at: null,
        response_minutes: null,
        resolve_minutes: null,
        resolved_on: null,
        events: [],
        ...found,
      }
    }

    case "kamra.api.create_ticket": {
      const session = await authService.whoami()
      return mutateDb(
        (draft) => {
          const list = (draft.guestRequests as Record<string, unknown>[] | undefined) || []
          const id = `TKT-${String(list.length + 1).padStart(3, "0")}`
          const roomName = params.room ? String(params.room) : null
          const activeStay = roomName
            ? draft.reservations.find((r) => r.room === roomName && r.status === "Checked In")
            : null
          const nowIso = new Date().toISOString().slice(0, 19)
          const ticket = {
            id,
            name: id,
            subject: String(params.subject || "Guest request"),
            description: params.description ? String(params.description) : null,
            category: String(params.category || "Housekeeping"),
            priority: String(params.priority || "Medium"),
            status: "Open",
            source: "Manual",
            room: roomName,
            guest_name: activeStay?.guest_name ?? (params.guest_name ? String(params.guest_name) : null),
            department: String(params.category || "Front Office"),
            due_by: `${today}T18:00:00`,
            breached: 0,
            overdue: false,
            creation: nowIso,
            assigned_to_user: null,
            assigned_to_name: null,
            assigned_by_name: null,
            assigned_at: null,
            resolved_by: null,
            resolved_by_name: null,
            resolved_on: null,
            resolution_note: null,
            age_hours: 0,
            minutes_left: 120,
            reopened_count: 0,
            events: [
              {
                kind: "Created",
                by: session.user,
                by_name: session.full_name,
                at: nowIso,
                from_value: null,
                to_value: "Open",
                note: params.description ? String(params.description) : null,
              },
            ],
          }
          list.unshift(ticket)
          draft.guestRequests = list
          draft.serviceRequests = list

          // Cross-department sync: Housekeeping / Maintenance tickets also create a room task
          if (roomName && (ticket.category === "Housekeeping" || ticket.category === "Maintenance")) {
            const rm = draft.rooms.find((r) => r.name === roomName)
            if (rm) {
              const hkId = `HK-${String(draft.housekeepingTasks.length + 1).padStart(3, "0")}`
              draft.housekeepingTasks.unshift({
                id: hkId,
                name: hkId,
                property: rm.property,
                room: rm.name,
                room_number: rm.room_number,
                floor: rm.floor,
                task_type: ticket.category === "Maintenance" ? "Maintenance" : "Stayover Clean",
                priority: ticket.priority === "Urgent" ? "Urgent" : ticket.priority === "High" ? "High" : "Normal",
                status: "Pending",
                assigned_to: null,
                assigned_name: null,
                notes: `${id}: ${ticket.subject}`,
                created_at: new Date().toISOString(),
              })
            }
          }
          return ticket
        },
        { doctype: "Service Ticket", is_new: true },
      )
    }

    case "kamra.tickets.claim_ticket":
    case "kamra.tickets.assign_ticket":
    case "kamra.tickets.start_ticket":
    case "kamra.tickets.resolve_ticket":
    case "kamra.tickets.reopen_ticket":
    case "kamra.tickets.add_ticket_note": {
      const session = await authService.whoami()
      const id = String(params.ticket || "")
      return mutateDb(
        (draft) => {
          const list = (draft.guestRequests as Record<string, unknown>[] | undefined) || []
          const t = list.find((x) => x.name === id || x.id === id) as Record<string, unknown> | undefined
          if (!t) throw Object.assign(new Error("Ticket not found"), { status: 404 })
          const events = (Array.isArray(t.events) ? t.events : []) as Record<string, unknown>[]
          const nowIso = new Date().toISOString().slice(0, 19)

          if (method === "kamra.tickets.claim_ticket" || method === "kamra.tickets.assign_ticket") {
            const targetUser = method === "kamra.tickets.claim_ticket" ? session.user : String(params.user || "")
            const emp = draft.staff.find((s) => s.user === targetUser)
            t.assigned_to_user = targetUser || null
            t.assigned_to_name = emp?.full_name || targetUser || null
            t.assigned_by_name = session.full_name
            t.assigned_at = nowIso
            events.push({
              kind: "Assigned",
              by: session.user,
              by_name: session.full_name,
              at: nowIso,
              from_value: null,
              to_value: targetUser,
              to_name: t.assigned_to_name,
              note: null,
            })
          } else if (method === "kamra.tickets.start_ticket") {
            const prev = t.status
            t.status = "In Progress"
            events.push({ kind: "Started", by: session.user, by_name: session.full_name, at: nowIso, from_value: prev, to_value: "In Progress", note: null })
          } else if (method === "kamra.tickets.resolve_ticket") {
            const prev = t.status
            t.status = "Resolved"
            t.resolved_by = session.user
            t.resolved_by_name = session.full_name
            t.resolved_on = nowIso
            t.resolution_note = params.resolution_note ? String(params.resolution_note) : null
            events.push({ kind: "Resolved", by: session.user, by_name: session.full_name, at: nowIso, from_value: prev, to_value: "Resolved", note: t.resolution_note })
          } else if (method === "kamra.tickets.reopen_ticket") {
            const prev = t.status
            t.status = "Open"
            t.reopened_count = Number(t.reopened_count || 0) + 1
            events.push({ kind: "Reopened", by: session.user, by_name: session.full_name, at: nowIso, from_value: prev, to_value: "Open", note: params.reason ? String(params.reason) : null })
          } else if (method === "kamra.tickets.add_ticket_note") {
            events.push({ kind: "Note", by: session.user, by_name: session.full_name, at: nowIso, from_value: null, to_value: null, note: params.note ? String(params.note) : null })
          }

          t.events = events
          return {
            description: null,
            resolution_note: null,
            assigned_by_name: null,
            assigned_at: null,
            first_response_at: null,
            response_minutes: null,
            resolve_minutes: null,
            resolved_on: null,
            ...t,
          }
        },
        { doctype: "Service Ticket", name: id },
      )
    }

    case "kamra.reports.sla_report": {
      const list = (db.guestRequests as Record<string, unknown>[] | undefined) || []
      const resolved = list.filter((t) => t.status === "Resolved").length
      const open = list.length - resolved
      const breached = list.filter((t) => Boolean(t.breached)).length
      const unassigned = list.filter((t) => t.status !== "Resolved" && !t.assigned_to_user).length
      const catMap: Record<string, { count: number; resolved: number; breached: number }> = {}
      const prioMap: Record<string, { count: number; resolved: number; breached: number }> = {}
      for (const t of list) {
        const c = String(t.category || "Other")
        const p = String(t.priority || "Medium")
        catMap[c] = catMap[c] || { count: 0, resolved: 0, breached: 0 }
        catMap[c].count += 1
        if (t.status === "Resolved") catMap[c].resolved += 1
        if (t.breached) catMap[c].breached += 1
        prioMap[p] = prioMap[p] || { count: 0, resolved: 0, breached: 0 }
        prioMap[p].count += 1
        if (t.status === "Resolved") prioMap[p].resolved += 1
        if (t.breached) prioMap[p].breached += 1
      }
      return {
        from: addDays(today, -30),
        to: today,
        total: list.length,
        resolved,
        open,
        breached,
        breach_pct: list.length ? Math.round((breached / list.length) * 100) : 0,
        avg_resolve_mins: 42,
        by_category: Object.entries(catMap).map(([label, v]) => ({
          label,
          ...v,
          breach_pct: v.count ? Math.round((v.breached / v.count) * 100) : 0,
          avg_resolve_mins: 35,
        })),
        by_priority: Object.entries(prioMap).map(([label, v]) => ({
          label,
          ...v,
          breach_pct: v.count ? Math.round((v.breached / v.count) * 100) : 0,
          avg_resolve_mins: 30,
        })),
        overdue: list
          .filter((t) => Boolean(t.overdue))
          .map((t) => ({
            name: t.name,
            subject: t.subject,
            assigned_to_user: t.assigned_to_user,
            category: t.category,
            priority: t.priority,
            overdue_hours: 1,
          })),
        by_resolver: [
          { user: "ramesh@kamra.local", name: "Ramesh Yadav", resolved: 1, breached: 0, avg_resolve_mins: 35 },
          { user: "restaurant@yopmail.com", name: "Kabir Malhotra", resolved: 1, breached: 0, avg_resolve_mins: 20 },
        ],
        aging: [
          { label: "< 4h", count: open },
          { label: "4h - 24h", count: 0 },
          { label: "> 24h", count: 0 },
        ],
        oldest_open: list
          .filter((t) => t.status !== "Resolved")
          .slice(0, 5)
          .map((t) => ({
            name: t.name,
            subject: t.subject,
            category: t.category,
            priority: t.priority,
            status: t.status,
            age_days: 0,
            assigned_to_user: t.assigned_to_user,
            assigned_to_name: t.assigned_to_name,
          })),
        open_total: open,
        unassigned_open: unassigned,
      }
    }

    case "kamra.whatsapp.threads":
      return []

    case "kamra.api.cashier_pin_status":
      return { has_pin: true, verified: true }

    case "kamra.api.verify_cashier_pin":
      return { ok: true, verified: true }

    case "kamra.api.developer_info":
      return { api_mode: "mock", version: "2.0.0", base_url: "/api/v1" }

    // -------------------------------------------------------------------------
    // Safe shape-aware fallback for secondary modules
    // -------------------------------------------------------------------------
    default: {
      if (
        method.endsWith("_list") ||
        method.endsWith(".list") ||
        method.includes("list_") ||
        method.endsWith("s") && !method.includes("status") && !method.includes("settings")
      ) {
        return []
      }
      return { ok: true }
    }
  }
}

// Re-export unused types to satisfy strict checks if needed
export type { FolioEntity, GuestEntity }
