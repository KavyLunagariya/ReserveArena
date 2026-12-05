import { useCallback, useEffect, useState } from 'react'
import { ArrowDownRight, CalendarDays, CheckCircle2, MapPin, Shield } from 'lucide-react'
import toast from 'react-hot-toast'
import { HERO_TURF_IMAGE } from '../api/constants'
import { getNowIST, getRollingScheduleDays, isSlotExpired } from '../utils/timeUtils'
import ArenaCard from '../components/booking/ArenaCard'
import BookedSlotsList from '../components/admin/BookedSlotsList'
import MyBookingsList from '../components/booking/MyBookingsList'
import SlotPicker from '../components/booking/SlotPicker'
import { useAuth } from '../context/AuthContext'

export default function HomePage({
  activeTab,
  onTabChange,
  arenas,
  equipmentList = [],
  bookings,
  holds = [],
  serverClockOffsetMs = 0,
  lastSyncIST = '',
  onAcquireHold,
  onReleaseHold,
  onClearUserHolds,
  isLoadingData = false,
  selectedArenaId: controlledArenaId,
  onSelectArena,
  highlightedSlotRange = '',
  onConfirmBatchBooking,
  onUpdateBookingStatus,
}) {
  const { currentUser } = useAuth()
  const [internalArenaId, setInternalArenaId] = useState(arenas[0]?.id || '')
  const selectedArenaId =
    controlledArenaId !== undefined && controlledArenaId !== null
      ? controlledArenaId
      : internalArenaId
  const setSelectedArenaId = useCallback(
    (arenaId) => {
      if (onSelectArena) {
        onSelectArena(arenaId)
      } else {
        setInternalArenaId(arenaId)
      }
    },
    [onSelectArena]
  )
  const [selectedSlots, setSelectedSlots] = useState([])

  useEffect(() => {
    if (arenas.length > 0 && !arenas.some((a) => a.id === selectedArenaId)) {
      setSelectedArenaId(arenas[0].id)
    }
  }, [arenas, selectedArenaId, setSelectedArenaId])

  // Automatically prune any cart item that becomes pending/confirmed in live MongoDB state,
  // whose IST start hour has now passed, or whose 5-minute hold lock has expired
  const pruneCartSlots = useCallback(
    (notifyExpired = false) => {
      if (selectedSlots.length === 0) return
      const nowIST = getNowIST()
      const serverNowMs = Date.now() + serverClockOffsetMs
      const occupiedKeys = new Set()
      bookings.forEach((b) => {
        const status = String(b.status || '').toLowerCase()
        if (status === 'pending' || status === 'confirmed') {
          const covered =
            Array.isArray(b.slots) && b.slots.length > 0 ? b.slots : [b.timeSlot]
          covered.forEach((slotRange) => {
            occupiedKeys.add(`${b.arenaId}__${b.dateKey}__${slotRange}`)
          })
        }
      })

      let timeExpiredCount = 0
      let holdExpiredCount = 0
      const expiredHoldItems = []

      setSelectedSlots((prev) => {
        const next = prev.filter((item) => {
          const covered =
            Array.isArray(item.slots) && item.slots.length > 0 ? item.slots : [item.slot]
          const isOccupied = covered.some((r) =>
            occupiedKeys.has(`${item.arenaId}__${item.date}__${r}`)
          )
          const hasTimeExpired = covered.some((r) => isSlotExpired(item.date, r, nowIST))
          const holdDeadlineMs = item.expiresAt ? Date.parse(item.expiresAt) : NaN
          const hasHoldExpired =
            !Number.isNaN(holdDeadlineMs) && serverNowMs >= holdDeadlineMs

          if (hasTimeExpired) {
            timeExpiredCount += 1
          } else if (hasHoldExpired) {
            holdExpiredCount += 1
            expiredHoldItems.push(item)
          }
          return !isOccupied && !hasTimeExpired && !hasHoldExpired
        })
        return next.length === prev.length ? prev : next
      })

      if (expiredHoldItems.length > 0 && onReleaseHold) {
        expiredHoldItems.forEach((item) => {
          onReleaseHold({
            arenaId: item.arenaId,
            date: item.date,
            slots: item.slots,
            slot: item.slot,
          })
        })
      }

      if (notifyExpired && holdExpiredCount > 0) {
        toast.error('Your 5-minute slot hold expired. Re-select the slot if still open.')
      }
      if (notifyExpired && timeExpiredCount > 0) {
        toast.error('Removed expired slot from cart as its time has passed')
      }
    },
    [bookings, onReleaseHold, selectedSlots.length, serverClockOffsetMs]
  )

  useEffect(() => {
    pruneCartSlots(false)
  }, [pruneCartSlots])

  useEffect(() => {
    if (selectedSlots.length === 0) return undefined
    const timer = setInterval(() => {
      pruneCartSlots(true)
    }, 1000)
    return () => clearInterval(timer)
  }, [pruneCartSlots, selectedSlots.length])

  useEffect(() => {
    if (activeTab === 'schedule') {
      const el = document.getElementById('schedule-section')
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    } else if (activeTab === 'arenas') {
      const el = document.getElementById('arenas-section')
      if (el && window.scrollY > 360) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }, [activeTab])

  const handleToggleSlot = useCallback(
    async (slotItem) => {
      const existingItem = selectedSlots.find((item) => item.key === slotItem.key)
      if (existingItem) {
        setSelectedSlots((prev) => prev.filter((item) => item.key !== slotItem.key))
        if (onReleaseHold) {
          await onReleaseHold({
            arenaId: existingItem.arenaId,
            date: existingItem.date,
            slots: existingItem.slots,
            slot: existingItem.slot,
          })
        }
        return { ok: true, action: 'removed' }
      }

      let expiresAt = new Date(Date.now() + 5 * 60 * 1000 + serverClockOffsetMs).toISOString()
      if (onAcquireHold) {
        const res = await onAcquireHold({
          arenaId: slotItem.arenaId,
          arenaName: slotItem.arenaName,
          date: slotItem.date,
          slots: slotItem.slots,
          slot: slotItem.slot,
          durationHours: slotItem.durationHours,
        })
        if (!res?.ok) {
          toast.error(res?.error || 'Could not temporarily lock this slot.')
          return { ok: false, error: res?.error }
        }
        if (res.expiresAt) {
          expiresAt = res.expiresAt
        }
      }

      setSelectedSlots((prev) => {
        if (prev.some((item) => item.key === slotItem.key)) return prev
        return [...prev, { ...slotItem, expiresAt }]
      })
      return { ok: true, action: 'added', expiresAt }
    },
    [onAcquireHold, onReleaseHold, selectedSlots, serverClockOffsetMs]
  )

  const handleRemoveSlot = useCallback(
    (key) => {
      const target = selectedSlots.find((item) => item.key === key)
      setSelectedSlots((prev) => prev.filter((item) => item.key !== key))
      if (target && onReleaseHold) {
        onReleaseHold({
          arenaId: target.arenaId,
          date: target.date,
          slots: target.slots,
          slot: target.slot,
        })
      }
    },
    [onReleaseHold, selectedSlots]
  )

  const handleClearSlots = useCallback(
    (skipServerRelease = false) => {
      setSelectedSlots([])
      if (!skipServerRelease && onClearUserHolds) {
        onClearUserHolds()
      }
    },
    [onClearUserHolds]
  )

  const handleBookNowFromCard = (arenaId) => {
    setSelectedArenaId(arenaId)
    onTabChange('schedule')
    setTimeout(() => {
      const el = document.getElementById('schedule-section')
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }, 50)
  }

  const minBaseRate =
    arenas.length > 0
      ? Math.min(...arenas.map((a) => Number(a.baseRate || 0)))
      : 0

  if (activeTab === 'bookings') {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {currentUser?.role === 'admin' ? (
          <BookedSlotsList
            bookings={bookings}
            onUpdateStatus={onUpdateBookingStatus}
            onViewAdminPortal={() => onTabChange('admin')}
          />
        ) : (
          <MyBookingsList
            bookings={bookings}
            onBookNew={() => onTabChange('schedule')}
          />
        )}
      </main>
    )
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-12">
      {/* Split Editorial Hero Banner */}
      <section className="bg-[#172F25] rounded-3xl border border-[#27493B] shadow-xs overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Editorial Copy */}
          <div className="lg:col-span-7 p-7 sm:p-10 lg:p-12 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#101820] border border-[#22C55E]/30 text-xs font-semibold text-white">
                <MapPin className="w-3.5 h-3.5 text-[#22C55E]" />
                <span>ReserveArena Club Grounds · Open 6:00 AM – 10:00 PM</span>
              </div>

              <h1 className="font-serif text-3xl sm:text-4xl lg:text-[44px] font-semibold text-white tracking-tight leading-[1.12] mt-5">
                Elite Sports Turf &amp; Arena Booking
              </h1>

              <p className="text-base sm:text-lg text-[#A7B0AA] leading-relaxed mt-4 max-w-xl">
                Reserve championship-grade 5-a-side football pitches, cushioned outdoor pickleball
                courts, and climate-controlled cricket nets—select single or multi-day slots and
                check out in one click.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleBookNowFromCard(selectedArenaId || arenas[0]?.id)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#22C55E] text-[#101820] text-sm font-semibold hover:bg-[#16A34A] transition-colors shadow-xs cursor-pointer"
                >
                  <CalendarDays className="w-4 h-4" />
                  <span>Reserve Time Slots</span>
                </button>
                <a
                  href="#arenas-section"
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl bg-[#101820] text-white border border-[#27493B] text-sm font-semibold hover:border-[#22C55E]/60 transition-colors"
                >
                  <span>Explore Arenas</span>
                  <ArrowDownRight className="w-4 h-4 text-[#A3FF12]" />
                </a>
              </div>
            </div>

            {/* Club Trust Bar */}
            <div className="mt-9 pt-6 border-t border-[#27493B] grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-white">Multi-Slot Cart</div>
                  <div className="text-xs text-[#A7B0AA]">Mix days, times &amp; arenas</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Shield className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-white">Pro Surfaces</div>
                  <div className="text-xs text-[#A7B0AA]">FIFA Grade &amp; cushioned acrylic</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <CalendarDays className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-white">Transparent Rates</div>
                  <div className="text-xs text-[#A7B0AA]">Clear standard &amp; peak pricing</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Stadium Turf Photography */}
          <div className="lg:col-span-5 relative min-h-[280px] lg:min-h-full bg-[#101820]">
            <img
              src={HERO_TURF_IMAGE}
              alt="Floodlit championship turf stadium pitch"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#101820]/85 via-[#101820]/25 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 rounded-xl bg-[#101820]/90 backdrop-blur-xs border border-[#22C55E]/30 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A3FF12]">
                    This Week&apos;s Window
                  </div>
                  <div className="text-sm font-semibold text-white mt-0.5">
                    {(() => {
                      const days = getRollingScheduleDays(5)
                      return `${days[0]?.shortDate || 'Today'} – ${
                        days[days.length - 1]?.shortDate || ''
                      } · ${arenas.length} Arenas Open`
                    })()}
                  </div>
                </div>
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#22C55E] text-[#101820] text-xs font-bold shrink-0">
                  {minBaseRate > 0 ? `₹${minBaseRate}+` : 'Live Rates'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Column ArenaCard Grid */}
      <section id="arenas-section" className="space-y-5 scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#A3FF12]">
              Club Facilities
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white mt-1">
              Select an Arena or Court
            </h2>
          </div>
          <p className="text-sm text-[#A7B0AA]">
            Hourly bookings include floodlights, locker room access, and drinking water.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {isLoadingData && arenas.length === 0 ? (
            <div className="col-span-full rounded-2xl bg-[#172F25] border border-[#27493B] p-8 text-center text-sm text-[#A7B0AA]">
              Loading ReserveArena facilities...
            </div>
          ) : (
            arenas.map((arena) => (
              <ArenaCard
                key={arena.id}
                arena={arena}
                isSelected={selectedArenaId === arena.id}
                onSelect={handleBookNowFromCard}
              />
            ))
          )}
        </div>
      </section>

      {/* Weekly Schedule & Multi-Slot Picker */}
      <div className="scroll-mt-24">
        <SlotPicker
          arenas={arenas}
          equipmentList={equipmentList}
          selectedArenaId={selectedArenaId}
          onSelectArena={setSelectedArenaId}
          highlightedSlotRange={highlightedSlotRange}
          bookings={bookings}
          holds={holds}
          serverClockOffsetMs={serverClockOffsetMs}
          lastSyncIST={lastSyncIST}
          selectedSlots={selectedSlots}
          onToggleSlot={handleToggleSlot}
          onRemoveSlot={handleRemoveSlot}
          onClearSlots={handleClearSlots}
          onConfirmBatchBooking={onConfirmBatchBooking}
          onViewMyBookings={() => onTabChange('bookings')}
        />
      </div>
    </main>
  )
}
