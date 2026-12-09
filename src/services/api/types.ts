/**
 * Core PMS entity interfaces & API contract types.
 * Designed so the frontend can switch seamlessly from local mock mode
 * (db.json + localStorage) to a NestJS REST backend (/api/v1/*).
 */

export type ApiMode = "mock" | "rest"

export interface ApiConfig {
  mode: ApiMode
  baseUrl: string
  simulatedDelayMs: number
}

export interface ApiResponse<T> {
  data: T
  meta?: {
    total?: number
    page?: number
    limit?: number
  }
}

export interface ListQueryParams {
  search?: string
  filters?: Record<string, unknown>
  sortBy?: string
  sortDir?: "asc" | "desc"
  page?: number
  limit?: number
}

export interface UserEntity {
  id: string
  name: string
  email: string
  username: string
  password: string
  full_name: string
  roles: string[]
  enabled: 0 | 1
  property: string
  avatar?: string | null
  phone?: string | null
  last_login?: string | null
}

export interface RoleEntity {
  id: string
  role: string
  label: string
  description: string
  assignable: boolean
}

export interface PermissionEntity {
  id: string
  role: string
  doctype: string
  read: boolean
  write: boolean
  create: boolean
  delete: boolean
  submit?: boolean
  cancel?: boolean
}

export interface HotelEntity {
  id: string
  name: string
  property_name: string
  code: string
  city: string
  state: string
  country: string
  address: string
  phone: string
  email: string
  currency: string
  timezone: string
  checkin_time: string
  checkout_time: string
  sell_message: string | null
  free_cancel_days: number
  cancellation_fee: "None" | "First Night" | "Full Stay"
  no_show_charge: "None" | "First Night" | "Full Stay"
  deposit_pct: number
  pets_allowed: 0 | 1
  pet_charge: number
  pet_charge_basis: "Per stay" | "Per night"
  has_levy: 0 | 1
  room_levy_label: string
  tax_percent: number
  business_date: string
  enabled_modules: string[]
}

export interface HotelSettingsEntity {
  id: string
  property: string
  module: string
  values: Record<string, unknown>
}

export interface FloorEntity {
  id: string
  name: string
  floor_name: string
  sort_order: number
  property: string
  disabled: 0 | 1
}

export interface RoomTypeEntity {
  id: string
  name: string
  room_type_name: string
  code: string
  property: string
  base_price: number
  adults_capacity: number
  children_capacity: number
  max_extra_beds: number
  description: string
  amenities: string[]
  images: string[]
}

export interface RoomEntity {
  id: string
  name: string
  room_number: string
  room_type: string
  floor: string
  property: string
  housekeeping_status: "Clean" | "Dirty" | "Inspected" | "Out of Order"
  occupancy_status: "Vacant" | "Occupied"
  accessible: 0 | 1
  smoking: 0 | 1
  notes?: string | null
  block?: { reason: string | null; to_date: string } | null
}

export interface GuestEntity {
  id: string
  name: string
  full_name: string
  phone: string | null
  email: string | null
  nationality: string | null
  id_type?: string | null
  id_number?: string | null
  address?: string | null
  vip: 0 | 1
  blacklisted: 0 | 1
  blacklist_reason?: string | null
  marketing_consent?: 0 | 1
  notes?: string | null
  stays: number
  last_stay: string | null
  total_spent?: number
}

export interface ReservationEntity {
  id: string
  name: string
  property: string
  guest: string
  guest_name: string
  phone?: string | null
  email?: string | null
  room_type: string
  room: string | null
  status:
    | "Confirmed"
    | "Checked In"
    | "Checked Out"
    | "Cancelled"
    | "No Show"
    | "Pending"
    | "Waitlisted"
  source: string
  booking_type?: string
  check_in_date: string
  check_out_date: string
  nights: number
  adults: number
  children: number
  rate_plan?: string | null
  meal_plan?: string | null
  room_rate: number
  total_amount: number
  paid_total: number
  balance_due: number
  special_requests: string | null
  channel: string | null
  precheckin_status: "Not Started" | "Submitted" | "Verified" | null
  eta: string | null
  etd?: string | null
  precheckin_token: string | null
  booked_by_name: string | null
  booked_by_phone: string | null
  booker_relation: string | null
  contact_preference: "Guest" | "Booker" | "Both" | null
  company: string | null
  travel_agent?: string | null
  created_at: string
}

export interface StaffEntity {
  id: string
  name: string
  user: string
  full_name: string
  email: string
  phone: string
  department: string
  job_role: string
  roles: string[]
  status: "Active" | "On Leave" | "Inactive"
  shift?: string
  enabled: 0 | 1
  joined_on?: string
}

export interface DepartmentEntity {
  id: string
  name: string
  department_name: string
  head?: string | null
  description?: string
}

export interface HousekeepingTaskEntity {
  id: string
  name: string
  property: string
  room: string
  room_number: string
  floor: string
  task_type: "Checkout Clean" | "Stayover Clean" | "Deep Clean" | "Inspection" | "Maintenance"
  priority: "Low" | "Normal" | "High" | "Urgent"
  status: "Pending" | "In Progress" | "Completed" | "Verified" | "Rejected"
  assigned_to: string | null
  assigned_name: string | null
  notes?: string | null
  created_at: string
  completed_at?: string | null
}

export interface ServiceEntity {
  id: string
  name: string
  service_name: string
  category: string
  price: number
  gst_rate: number
  available: 0 | 1
  description?: string
}

export interface ServiceOrderEntity {
  id: string
  name: string
  property: string
  reservation: string | null
  room: string | null
  guest_name: string
  service: string
  service_name: string
  qty: number
  amount: number
  status: "Requested" | "In Progress" | "Completed" | "Cancelled"
  notes?: string | null
  created_at: string
}

export interface MenuCategoryEntity {
  id: string
  name: string
  category_name: string
  outlet: string
  sort_order: number
}

export interface MenuItemEntity {
  id: string
  name: string
  item_name: string
  category: string
  outlet: string
  price: number
  gst_rate: number
  food_type: "Veg" | "Non-Veg" | "Beverage" | "Alcohol"
  available: 0 | 1
  description?: string
  prep_time_mins?: number
}

export interface RestaurantOrderItem {
  item: string
  item_name: string
  qty: number
  rate: number
  amount: number
  notes?: string | null
  status?: "Pending" | "Preparing" | "Ready" | "Served" | "Void"
}

export interface RestaurantOrderEntity {
  id: string
  name: string
  property: string
  outlet: string
  order_type: "Dine In" | "Room Service" | "Takeaway"
  table_number: string | null
  room: string | null
  reservation: string | null
  guest_name: string | null
  waiter: string | null
  status: "Open" | "Kitchen" | "Ready" | "Served" | "Settled" | "Cancelled"
  payment_mode: string | null
  subtotal: number
  tax_amount: number
  discount_amount: number
  total_amount: number
  items: RestaurantOrderItem[]
  created_at: string
}

export interface FolioChargeEntity {
  id: string
  name: string
  date: string
  code: string
  description: string
  qty: number
  rate: number
  tax_amount: number
  amount: number
  voided?: 0 | 1
}

export interface FolioEntity {
  id: string
  name: string
  property: string
  reservation: string
  guest: string
  guest_name: string
  room: string | null
  status: "Open" | "Closed" | "Settled"
  charges: FolioChargeEntity[]
  total_charges: number
  total_payments: number
  balance: number
}

export interface PaymentEntity {
  id: string
  name: string
  property: string
  folio: string | null
  reservation: string | null
  guest: string | null
  guest_name: string
  amount: number
  mode: "Cash" | "Card" | "UPI" | "Bank Transfer" | "Corporate" | "OTA"
  reference: string | null
  status: "Completed" | "Pending" | "Refunded"
  date: string
  received_by: string
}

export interface InvoiceEntity {
  id: string
  name: string
  invoice_number: string
  property: string
  folio: string
  reservation: string | null
  guest_name: string
  date: string
  subtotal: number
  tax_amount: number
  total_amount: number
  paid_amount: number
  status: "Paid" | "Unpaid" | "Part Paid" | "Cancelled"
}

export interface ExpenseEntity {
  id: string
  name: string
  property: string
  vendor: string
  category: string
  description: string
  date: string
  due_date: string
  amount: number
  paid_amount: number
  status: "Paid" | "Approved" | "Pending" | "Cancelled"
}

export interface RatePlanEntity {
  id: string
  name: string
  rate_plan_name: string
  code: string
  property: string
  adjustment_pct: number
  is_default: 0 | 1
  refundable: 0 | 1
  description?: string
}

export interface AmenityEntity {
  id: string
  name: string
  amenity_name: string
  category: string
  icon?: string
}

export interface NotificationEntity {
  id: string
  name: string
  title: string
  message: string
  type: "info" | "warning" | "success" | "alert"
  read: 0 | 1
  route?: string | null
  created_at: string
}

export interface EnquiryEntity {
  id: string
  name: string
  guest_name: string
  phone: string
  email: string
  check_in_date: string
  check_out_date: string
  room_type: string
  adults: number
  children: number
  status: "Pending" | "Accepted" | "Declined"
  notes?: string | null
  created_at: string
}

export interface ReviewEntity {
  id: string
  name: string
  guest_name: string
  reservation: string | null
  rating: number
  comment: string
  source: string
  date: string
}

export interface ReportEntity {
  id: string
  name: string
  report_type: string
  title: string
  generated_at: string
  summary: Record<string, unknown>
}

export interface DatabaseSchema {
  users: UserEntity[]
  roles: RoleEntity[]
  permissions: PermissionEntity[]
  hotel: HotelEntity[]
  hotelSettings: HotelSettingsEntity[]
  floors: FloorEntity[]
  roomTypes: RoomTypeEntity[]
  rooms: RoomEntity[]
  reservations: ReservationEntity[]
  guests: GuestEntity[]
  staff: StaffEntity[]
  departments: DepartmentEntity[]
  housekeepingTasks: HousekeepingTaskEntity[]
  services: ServiceEntity[]
  serviceOrders: ServiceOrderEntity[]
  restaurantOrders: RestaurantOrderEntity[]
  menuCategories: MenuCategoryEntity[]
  menuItems: MenuItemEntity[]
  folios: FolioEntity[]
  payments: PaymentEntity[]
  invoices: InvoiceEntity[]
  expenses: ExpenseEntity[]
  ratePlans: RatePlanEntity[]
  amenities: AmenityEntity[]
  notifications: NotificationEntity[]
  enquiries: EnquiryEntity[]
  reviews: ReviewEntity[]
  reports: ReportEntity[]
  [key: string]: unknown[]
}
