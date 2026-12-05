import axios from 'axios'
import { formatHourLabel } from './constants'
import { formatDateLabelIST, getRollingScheduleDays } from '../utils/timeUtils'

export const API_BASE_URL = 'http://localhost:8000/api'
export const USER_STORAGE_KEY = 'reservearena_user'

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 8000,
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use((config) => {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    if (raw) {
      const user = JSON.parse(raw)
      if (user?.id !== undefined && user?.id !== null) {
        config.headers['user-id'] = String(user.id)
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return config
})

function getDynamicDayLabel(dateKey) {
  const rollingMatch = getRollingScheduleDays(5).find((day) => day.key === dateKey)
  if (rollingMatch) return rollingMatch.fullLabel
  return formatDateLabelIST(dateKey) || dateKey
}

const ARENA_SURFACE_META = {
  'Green Football Turf': 'FIFA Quality Pro 50mm Turf',
  'Bright Blue Pickleball Court': 'Cushioned Acrylic Hardcourt',
  'Indoor Box Cricket Net': 'Shock-Absorbent AstroMat Pitch',
}

const EQUIPMENT_META = {
  'Pro Match Football': {
    description: 'FIFA-certified thermally bonded match ball',
    sportTag: 'Football',
  },
  'Pickleball Paddle Set': {
    description: '2 carbon-fiber paddles & 4 outdoor balls',
    sportTag: 'Pickleball',
  },
  'Cricket Kit & Stumps': {
    description: '2 willow bats, tennis/turf balls & spring stumps',
    sportTag: 'Cricket',
  },
  'Team Bibs': {
    description: 'Set of 10 breathable numbered training bibs',
    sportTag: 'All Sports',
  },
}

function deriveRangeFromSingleSlot(rawSlot) {
  const firstPart = String(rawSlot || '').split('-')[0].trim()
  const match = /^(\d{1,2}):00\s*(AM|PM)$/i.exec(firstPart)
  if (!match) return rawSlot ? [rawSlot] : []
  let h = Number(match[1])
  const meridiem = match[2].toUpperCase()
  if (meridiem === 'AM' && h === 12) h = 0
  if (meridiem === 'PM' && h !== 12) h += 12
  return [`${formatHourLabel(h)} - ${formatHourLabel(h + 1)}`]
}

export function normalizeArena(arena) {
  return {
    id: arena.id,
    name: arena.name,
    sport: arena.sport,
    specs: Array.isArray(arena.specs) ? arena.specs : [],
    baseRate: arena.base_rate ?? arena.baseRate ?? 0,
    peakRate: arena.peak_rate ?? arena.peakRate ?? 0,
    rating: arena.rating ?? '0.0',
    surface: arena.surface || ARENA_SURFACE_META[arena.name] || `${arena.sport} Facility`,
    image: arena.image,
  }
}

export function normalizeEquipment(item) {
  const meta = EQUIPMENT_META[item.name] || {}
  return {
    id: item.id,
    name: item.name,
    price: item.price,
    description: item.description || meta.description || 'Match-grade rental equipment',
    sportTag: item.sportTag || meta.sportTag || 'All Sports',
  }
}

export function normalizeBooking(booking, arenas = []) {
  const matchedArena = arenas.find(
    (a) => a.id === (booking.arena_id ?? booking.arenaId)
  )
  const slot = booking.slot ?? booking.timeSlot
  const slots =
    Array.isArray(booking.slots) && booking.slots.length > 0
      ? booking.slots
      : deriveRangeFromSingleSlot(slot)
  const durationHours = Number(booking.durationHours || slots.length || 1)
  const dateKey = booking.date ?? booking.dateKey
  const isPeak =
    typeof booking.isPeak === 'boolean'
      ? booking.isPeak
      : /07:00 PM|08:00 PM|09:00 PM/i.test(String(slot).split('-')[0])
  const equipment = Array.isArray(booking.equipment) ? booking.equipment : []
  const equipmentCost = equipment.reduce(
    (sum, item) => sum + (Number(item?.price) || 0),
    0
  )
  const totalPrice = booking.amount ?? booking.totalPrice ?? 0
  const basePrice =
    booking.basePrice ?? Math.max(0, totalPrice - equipmentCost)

  const rawId = booking.id
  const displayId =
    typeof rawId === 'number' ? `BK-${1040 + rawId}` : String(rawId)

  return {
    id: rawId,
    _id: booking._id,
    displayId,
    batchId: booking.batchId || null,
    arenaId: booking.arena_id ?? booking.arenaId,
    arenaName: booking.arena_name ?? booking.arenaName,
    sport: booking.sport || matchedArena?.sport || 'Arena',
    userId: booking.user_id ?? booking.userId,
    userName: booking.userName || '',
    userPhone: booking.userPhone || '',
    userEmail: booking.userEmail || '',
    paymentMethod: booking.paymentMethod || 'UPI',
    paymentRef: booking.paymentRef || '',
    dateKey,
    dateLabel: booking.dateLabel || getDynamicDayLabel(dateKey),
    timeSlot: slot,
    slots,
    durationHours,
    isPeak,
    basePrice,
    equipment,
    totalPrice,
    status: String(booking.status || 'pending').toLowerCase(),
  }
}
