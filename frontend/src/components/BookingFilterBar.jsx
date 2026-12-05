import { useId, useMemo } from 'react'
import {
  Calendar,
  Clock,
  Filter,
  MapPin,
  RotateCcw,
  Search,
} from 'lucide-react'
import { formatHourLabel, TIME_SLOTS } from '../api/constants'
import {
  applyBookingFilters,
  DEFAULT_ARENA_OPTIONS,
  DEFAULT_BOOKING_FILTERS,
  extractBookingStartHours,
  hasActiveBookingFilters,
  TIME_WINDOW_OPTIONS,
} from '../utils/bookingFilters'
import { formatDateLabelIST, getNowIST } from '../utils/timeUtils'

export {
  applyBookingFilters,
  DEFAULT_ARENA_OPTIONS,
  DEFAULT_BOOKING_FILTERS,
  extractBookingStartHours,
  hasActiveBookingFilters,
  TIME_WINDOW_OPTIONS,
}

const STATUS_FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'pending', label: 'Pending' },
  { id: 'cancelled', label: 'Cancelled' },
]

const TIMELINE_FILTER_OPTIONS = [
  { id: 'all', label: 'All Timelines' },
  { id: 'today_live', label: "Today's Live & Upcoming" },
  { id: 'upcoming', label: 'Upcoming Future' },
  { id: 'past', label: 'Past / Completed' },
]

function addDaysToDateStr(dateStr, offsetDays) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim())
  if (!match) return ''
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + offsetDays)
  )
  return dt.toISOString().slice(0, 10)
}

export default function BookingFilterBar({
  bookings = [],
  filters = DEFAULT_BOOKING_FILTERS,
  onChangeFilters,
  totalCount,
  filteredCount,
  showSearch = false,
  showTimeline = false,
  searchPlaceholder = 'Search by player, phone, email, or arena...',
  nowIST: externalNowIST,
}) {
  const nowIST = externalNowIST?.dateStr ? externalNowIST : getNowIST()
  const datePickerId = useId()
  const exactHourId = useId()
  const todayStr = nowIST.dateStr
  const tomorrowStr = useMemo(() => addDaysToDateStr(todayStr, 1), [todayStr])

  const effectiveTotal = typeof totalCount === 'number' ? totalCount : bookings.length
  const effectiveFiltered = typeof filteredCount === 'number' ? filteredCount : effectiveTotal
  const filtersActive = hasActiveBookingFilters(filters)

  const dynamicDatePills = useMemo(() => {
    const dateSet = new Set()
    bookings.forEach((b) => {
      const key = String(b.dateKey || b.date || '').trim()
      if (/^\d{4}-\d{2}-\d{2}$/.test(key) && key !== todayStr && key !== tomorrowStr) {
        dateSet.add(key)
      }
    })
    return Array.from(dateSet)
      .sort()
      .map((dateStr) => ({
        dateStr,
        label: formatDateLabelIST(dateStr) || dateStr,
      }))
  }, [bookings, todayStr, tomorrowStr])

  const hourDropdownOptions = useMemo(() => {
    const byHour = new Map()
    TIME_SLOTS.forEach((s) => {
      byHour.set(s.hour24, { hour24: s.hour24, range: s.range })
    })
    // Ensure 10:00 PM - 11:00 PM is always available alongside any custom booking hours
    byHour.set(22, {
      hour24: 22,
      range: `${formatHourLabel(22)} - ${formatHourLabel(23)}`,
    })
    bookings.forEach((b) => {
      extractBookingStartHours(b).forEach((h) => {
        if (!byHour.has(h) && h >= 0 && h <= 23) {
          byHour.set(h, {
            hour24: h,
            range: `${formatHourLabel(h)} - ${formatHourLabel((h + 1) % 24)}`,
          })
        }
      })
    })
    return Array.from(byHour.values()).sort((a, b) => a.hour24 - b.hour24)
  }, [bookings])

  const arenaOptions = useMemo(() => {
    const set = new Set(DEFAULT_ARENA_OPTIONS)
    bookings.forEach((b) => {
      const name = String(b.arenaName || b.arena_name || '').trim()
      if (name) set.add(name)
    })
    return Array.from(set)
  }, [bookings])

  const statusCounts = useMemo(() => {
    const counts = { all: bookings.length, confirmed: 0, pending: 0, cancelled: 0 }
    bookings.forEach((b) => {
      const st = String(b.status || 'pending').toLowerCase()
      if (st in counts) counts[st] += 1
    })
    return counts
  }, [bookings])

  const updateField = (patch) => {
    if (!onChangeFilters) return
    onChangeFilters({ ...filters, ...patch })
  }

  const handleReset = () => {
    if (!onChangeFilters) return
    onChangeFilters({ ...DEFAULT_BOOKING_FILTERS })
  }

  return (
    <div
      className="rounded-2xl border border-[#27493B] bg-[#172F25] p-4 sm:p-5 shadow-2xs space-y-4"
      aria-label="Booking day, time, status, and arena filters"
    >
      {/* Top Bar: Counter, Optional Search, Arena Selector, Reset */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#27493B]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white">
            <Filter className="w-3.5 h-3.5 text-[#A3FF12]" />
            <span>Filter Bookings</span>
          </span>
          <span className="inline-flex items-center rounded-full bg-[#101820] border border-[#22C55E]/35 px-3 py-1 text-xs font-semibold text-[#A3FF12] tabular-nums">
            Showing {effectiveFiltered} of {effectiveTotal} bookings
          </span>
          {filtersActive && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#101820] border border-[#A3FF12]/40 px-3 py-1 text-xs font-semibold text-[#A3FF12] hover:bg-[#A3FF12] hover:text-[#101820] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          {showSearch && (
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#A7B0AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={filters.searchQuery || ''}
                onChange={(e) => updateField({ searchQuery: e.target.value })}
                placeholder={searchPlaceholder}
                aria-label="Search bookings"
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#27493B] bg-[#101820] text-xs sm:text-sm text-white placeholder:text-[#A7B0AA]/60 focus:outline-none focus:ring-2 focus:ring-[#A3FF12]/25 focus:border-[#22C55E]"
              />
            </div>
          )}

          <div className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
            <select
              aria-label="Filter by arena"
              value={filters.arena}
              onChange={(e) => updateField({ arena: e.target.value })}
              className="rounded-xl border border-[#27493B] bg-[#101820] px-3 py-1.5 text-xs sm:text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#A3FF12]/25 focus:border-[#22C55E] cursor-pointer"
            >
              <option value="all">All Arenas</option>
              {arenaOptions.map((arenaName) => (
                <option key={arenaName} value={arenaName}>
                  {arenaName}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Day-Wise Filter Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA] mr-1">
            <Calendar className="w-3.5 h-3.5 text-[#22C55E]" />
            Day:
          </span>

          {[
            { id: 'all', label: 'All Days' },
            { id: todayStr, label: 'Today' },
            { id: tomorrowStr, label: 'Tomorrow' },
            ...dynamicDatePills.map((d) => ({ id: d.dateStr, label: d.label })),
          ].map((pill) => {
            const active = filters.day === pill.id
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => updateField({ day: pill.id })}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#22C55E] text-[#101820] border-[#22C55E] shadow-2xs'
                    : 'bg-[#101820] text-[#A7B0AA] border-[#27493B] hover:border-[#22C55E]/60 hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label
            htmlFor={datePickerId}
            className="text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA] whitespace-nowrap"
          >
            Jump Date:
          </label>
          <input
            id={datePickerId}
            type="date"
            value={filters.day !== 'all' ? filters.day : ''}
            onChange={(e) => updateField({ day: e.target.value || 'all' })}
            className="rounded-xl border border-[#27493B] bg-[#101820] px-2.5 py-1 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#A3FF12]/25 focus:border-[#22C55E] cursor-pointer"
          />
        </div>
      </div>

      {/* Time-Wise Filter Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA] mr-1">
            <Clock className="w-3.5 h-3.5 text-[#22C55E]" />
            Time:
          </span>

          {TIME_WINDOW_OPTIONS.map((opt) => {
            const active = filters.timeWindow === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateField({ timeWindow: opt.id })}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#A3FF12] text-[#101820] border-[#A3FF12] shadow-2xs'
                    : 'bg-[#101820] text-[#A7B0AA] border-[#27493B] hover:border-[#22C55E]/60 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label
            htmlFor={exactHourId}
            className="text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA] whitespace-nowrap"
          >
            Exact Slot:
          </label>
          <select
            id={exactHourId}
            aria-label="Filter by exact slot hour"
            value={filters.exactHour}
            onChange={(e) => updateField({ exactHour: e.target.value })}
            className="rounded-xl border border-[#27493B] bg-[#101820] px-2.5 py-1 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#A3FF12]/25 focus:border-[#22C55E] cursor-pointer"
          >
            <option value="all">All Hours</option>
            {hourDropdownOptions.map((slotOpt) => (
              <option key={slotOpt.hour24} value={String(slotOpt.hour24)}>
                {slotOpt.range}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Status (& Optional Timeline) Quick Pills Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA] mr-1">
            Status:
          </span>
          {STATUS_FILTER_OPTIONS.map((opt) => {
            const active = filters.status === opt.id
            const count = statusCounts[opt.id] ?? 0
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateField({ status: opt.id })}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#22C55E] text-[#101820] border-[#22C55E]'
                    : 'bg-[#101820] text-[#A7B0AA] border-[#27493B] hover:border-[#22C55E]/60 hover:text-white'
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`inline-flex items-center justify-center min-w-[18px] h-4 px-1 rounded-full text-[10px] font-bold ${
                    active ? 'bg-[#101820] text-[#A3FF12]' : 'bg-[#172F25] text-white'
                  }`}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        {showTimeline && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA] mr-1">
              Timeline:
            </span>
            {TIMELINE_FILTER_OPTIONS.map((opt) => {
              const active = filters.timeline === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateField({ timeline: opt.id })}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#A3FF12] text-[#101820] border-[#A3FF12]'
                      : 'bg-[#101820] text-[#A7B0AA] border-[#27493B] hover:border-[#22C55E]/60 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
