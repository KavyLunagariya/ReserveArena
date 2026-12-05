import { useEffect, useMemo, useState } from 'react'
import { Check, Loader2, X, AlertCircle, Clock, RotateCcw } from 'lucide-react'
import { categorizeBookingTimeline, getNowIST } from '../../utils/timeUtils'
import BookingFilterBar, {
  applyBookingFilters,
  DEFAULT_BOOKING_FILTERS,
  hasActiveBookingFilters,
} from '../BookingFilterBar'

const formatINR = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value)

const STATUS_BADGES = {
  pending: {
    label: 'PENDING APPROVAL',
    classes: 'border-amber-400/40 bg-amber-500/15 text-amber-300',
  },
  confirmed: {
    label: 'CONFIRMED',
    classes: 'border-[#22C55E]/40 bg-[#22C55E]/15 text-[#A3FF12]',
  },
  cancelled: {
    label: 'CANCELLED',
    classes: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
  },
}

export default function AllBookingsTable({ bookings = [], onUpdateBookingStatus }) {
  const [filters, setFilters] = useState(() => ({ ...DEFAULT_BOOKING_FILTERS }))
  const [updatingKey, setUpdatingKey] = useState(null)
  const [actionError, setActionError] = useState('')
  const [nowTickIST, setNowTickIST] = useState(() => getNowIST())

  useEffect(() => {
    const timer = setInterval(() => {
      setNowTickIST(getNowIST())
    }, 30000)
    return () => clearInterval(timer)
  }, [])

  const filteredBookings = useMemo(
    () => applyBookingFilters(bookings, filters, nowTickIST),
    [bookings, filters, nowTickIST]
  )
  const filtersActive = hasActiveBookingFilters(filters)

  const pendingCount = bookings.filter(
    (b) => String(b.status || 'pending').toLowerCase() === 'pending'
  ).length

  const handleStatusChange = async (booking, nextStatus) => {
    if (!onUpdateBookingStatus) return
    const targetId = booking._id || booking.id
    const opKey = `${targetId}:${nextStatus}`
    setActionError('')
    setUpdatingKey(opKey)
    const result = await onUpdateBookingStatus(targetId, nextStatus)
    setUpdatingKey(null)
    if (result && result.ok === false) {
      setActionError(result.error || 'Could not update booking status.')
    }
  }

  return (
    <section
      aria-labelledby="all-bookings-heading"
      className="rounded-xl border border-[#27493B] bg-[#172F25] p-6 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#27493B] pb-4">
        <div>
          <h2 id="all-bookings-heading" className="text-xl font-bold tracking-tight text-white">
            All Reservations
          </h2>
          <p className="mt-1 text-sm text-[#A7B0AA]">
            Approve pending player requests or cancel reservations to immediately free time slots.
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#101820] border border-[#27493B] px-2.5 py-0.5 text-[11px] font-semibold text-white">
            <Clock className="w-3 h-3 text-[#22C55E]" />
            <span>Facility Time (IST): {nowTickIST.formattedTime} · {nowTickIST.dateStr}</span>
          </div>
          <div className="text-xs font-medium text-[#A7B0AA]">
            Pending approvals: <span className="font-semibold text-[#A3FF12]">{pendingCount}</span>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <BookingFilterBar
          bookings={bookings}
          filters={filters}
          onChangeFilters={setFilters}
          totalCount={bookings.length}
          filteredCount={filteredBookings.length}
          showSearch
          showTimeline
          searchPlaceholder="Search player, booking ID, phone, or arena..."
          nowIST={nowTickIST}
        />
      </div>

      {actionError && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200"
        >
          <AlertCircle className="h-4 w-4 text-rose-300 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="all-bookings-caption"
        className="mt-5 overflow-x-auto rounded-lg border border-[#27493B]"
      >
        <table className="w-full min-w-[1080px] border-collapse text-left text-sm">
          <caption id="all-bookings-caption" className="sr-only">
            All customer turf bookings
          </caption>
          <thead className="border-b border-[#27493B] bg-[#101820] text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]">
            <tr>
              <th scope="col" className="px-4 py-3">Booking ID</th>
              <th scope="col" className="px-4 py-3">Player</th>
              <th scope="col" className="px-4 py-3">Phone</th>
              <th scope="col" className="px-4 py-3">Arena</th>
              <th scope="col" className="px-4 py-3">Date</th>
              <th scope="col" className="px-4 py-3">Time Slot</th>
              <th scope="col" className="px-4 py-3">Equipment</th>
              <th scope="col" className="px-4 py-3 text-right">Payment &amp; Amount</th>
              <th scope="col" className="px-4 py-3 text-center">Status</th>
              <th scope="col" className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#27493B] bg-[#172F25]">
            {filteredBookings.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-sm text-[#A7B0AA]">
                  <div>No reservations match your selected day/time filters.</div>
                  {filtersActive && (
                    <button
                      type="button"
                      onClick={() => setFilters({ ...DEFAULT_BOOKING_FILTERS })}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#22C55E] px-3.5 py-1.5 text-xs font-semibold text-[#101820] hover:bg-[#16A34A] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Clear Filters</span>
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              filteredBookings.map((booking) => {
                const bookingId = booking.displayId || booking.id
                const targetId = booking._id || booking.id
                const dateDisplay = booking.dateLabel || booking.dateKey || booking.date
                const amountPaid = booking.totalPrice ?? booking.amount ?? 0
                const equipmentList = Array.isArray(booking.equipment) ? booking.equipment : []
                const normalizedStatus = String(booking.status || 'pending').toLowerCase()
                const badge = STATUS_BADGES[normalizedStatus] || STATUS_BADGES.pending
                const isConfirming = updatingKey === `${targetId}:confirmed`
                const isCancelling = updatingKey === `${targetId}:cancelled`
                const isRowBusy = isConfirming || isCancelling
                const timelineCat = categorizeBookingTimeline(
                  booking.dateKey || booking.date,
                  booking.timeSlot,
                  booking.durationHours,
                  nowTickIST
                )
                const isPastCompleted =
                  timelineCat === 'past' && normalizedStatus !== 'cancelled'

                return (
                  <tr
                    key={booking._id || booking.id}
                    className={`transition-colors hover:bg-[#101820]/50 ${
                      timelineCat === 'past' ? 'opacity-80 bg-[#101820]/25' : ''
                    }`}
                  >
                    <td className="px-4 py-3.5 font-mono text-xs font-semibold text-[#A3FF12]">
                      <div>{bookingId}</div>
                      {booking.batchId && (
                        <div className="mt-0.5 text-[10px] font-normal text-[#A7B0AA]">
                          {booking.batchId}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[#A7B0AA]">
                      <span className="font-mono text-xs text-[#A7B0AA]">#{booking.userId}</span>
                      {booking.userName ? (
                        <span className="ml-1 text-xs font-medium text-white">
                          ({booking.userName})
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-white whitespace-nowrap">
                      {booking.userPhone || '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-white">{booking.arenaName}</div>
                      <div className="text-xs text-[#A7B0AA]">{booking.sport}</div>
                    </td>
                    <td className="px-4 py-3.5 text-white tabular-nums">{dateDisplay}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-[#A7B0AA]">
                      {booking.timeSlot}
                    </td>
                    <td className="px-4 py-3.5">
                      {equipmentList.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {equipmentList.map((item, idx) => {
                            const label = typeof item === 'string' ? item : item?.name
                            return (
                              <span
                                key={`${booking.id}-eq-${item?.id || label || idx}`}
                                className="inline-block rounded-md border border-[#27493B] bg-[#101820] px-2 py-0.5 text-xs text-white"
                              >
                                {label}
                              </span>
                            )
                          })}
                        </div>
                      ) : (
                        <span className="text-xs text-[#A7B0AA]/60">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums">
                      <div className="font-semibold text-[#A3FF12]">
                        {formatINR(amountPaid)}
                      </div>
                      {(booking.paymentMethod || booking.paymentRef) && (
                        <div className="mt-0.5 text-[11px] text-[#A7B0AA]">
                          {booking.paymentMethod || 'Counter'}
                          {booking.paymentRef ? ` · ${booking.paymentRef}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <div className="inline-flex flex-col items-center gap-1">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                        {isPastCompleted && (
                          <span className="inline-flex items-center rounded-full border border-[#27493B] bg-[#101820] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#A7B0AA]">
                            COMPLETED
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={normalizedStatus === 'confirmed' || isRowBusy}
                          onClick={() => handleStatusChange(booking, 'confirmed')}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            normalizedStatus === 'confirmed'
                              ? 'bg-[#101820] text-[#A7B0AA]/50 border border-[#27493B] cursor-not-allowed'
                              : 'bg-[#22C55E] text-[#101820] hover:bg-[#16A34A] cursor-pointer disabled:opacity-60'
                          }`}
                        >
                          {isConfirming ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Confirm</span>
                        </button>
                        <button
                          type="button"
                          disabled={normalizedStatus === 'cancelled' || isRowBusy}
                          onClick={() => handleStatusChange(booking, 'cancelled')}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            normalizedStatus === 'cancelled'
                              ? 'bg-[#101820] text-[#A7B0AA]/40 border border-[#27493B] cursor-not-allowed'
                              : 'bg-rose-500/15 text-rose-300 border border-rose-400/40 hover:bg-rose-500/25 cursor-pointer disabled:opacity-60'
                          }`}
                        >
                          {isCancelling ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <X className="h-3.5 w-3.5" />
                          )}
                          <span>Cancel</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
