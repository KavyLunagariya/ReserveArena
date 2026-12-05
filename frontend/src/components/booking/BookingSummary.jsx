import { CheckCircle2, Clock, Info, Receipt, Trash2, X } from 'lucide-react'
import { formatCountdownMMSS, getRemainingSeconds } from '../../utils/timeUtils'

export default function BookingSummary({
  selectedSlots = [],
  selectedEquipment = [],
  currentUser,
  serverAdjustedNowMs = Date.now(),
  isBooking = false,
  onRemoveSlot,
  onClearSlots,
  onConfirmAll,
}) {
  const earliestHoldSeconds = selectedSlots.reduce((minSec, item) => {
    if (!item.expiresAt) return minSec
    const sec = getRemainingSeconds(item.expiresAt, serverAdjustedNowMs)
    if (minSec === null) return sec
    return Math.min(minSec, sec)
  }, null)
  const slotsSubtotal = selectedSlots.reduce(
    (sum, item) => sum + Number(item.price || 0),
    0
  )
  const equipmentTotal = selectedEquipment.reduce(
    (sum, item) => sum + Number(item.price || 0),
    0
  )
  const grandTotal = selectedSlots.length > 0 ? slotsSubtotal + equipmentTotal : 0

  return (
    <div className="h-full flex flex-col justify-between rounded-2xl bg-[#101820] border border-[#27493B] p-5">
      <div>
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#27493B]">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#22C55E]" />
            <h4 className="text-sm font-semibold text-white">
              Checkout Summary
            </h4>
            {selectedSlots.length > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#22C55E] text-[#101820]">
                {selectedSlots.length} {selectedSlots.length === 1 ? 'Slot' : 'Slots'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {selectedSlots.length > 0 && (
              <button
                type="button"
                onClick={onClearSlots}
                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-300 hover:text-rose-200 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#A7B0AA]">
          <span>
            Player: <strong className="text-white">{currentUser?.name}</strong>
          </span>
          {selectedSlots.length > 0 && (
            <div className="flex items-center gap-2">
              {earliestHoldSeconds !== null && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                    earliestHoldSeconds <= 60
                      ? 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                      : 'bg-[#172F25] border-[#22C55E]/40 text-[#A3FF12]'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  Slot Lock Timer: {formatCountdownMMSS(earliestHoldSeconds)}
                </span>
              )}
              <span>Slots Subtotal: ₹{slotsSubtotal.toLocaleString('en-IN')}</span>
            </div>
          )}
        </div>

        {selectedSlots.length > 0 ? (
          <div className="mt-3.5 space-y-3 text-sm">
            {/* Itemized Selected Slots */}
            <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
              {selectedSlots.map((item) => (
                <div
                  key={item.key}
                  className="flex items-start justify-between gap-2.5 rounded-xl bg-[#172F25] border border-[#27493B] px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-white truncate">
                        {item.arenaName}
                      </span>
                      {item.isPeak && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#A3FF12]/15 text-[#A3FF12]">
                          Peak
                        </span>
                      )}
                      {item.expiresAt && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#101820] text-[#A3FF12] border border-[#22C55E]/35 tabular-nums">
                          {formatCountdownMMSS(
                            getRemainingSeconds(item.expiresAt, serverAdjustedNowMs)
                          )}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#A7B0AA] mt-0.5">
                      {item.dayLabel} · {item.slot}
                      {item.durationHours > 1 ? ` (${item.durationHours}h)` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold text-[#A3FF12] tabular-nums">
                      ₹{Number(item.price).toLocaleString('en-IN')}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveSlot(item.key)}
                      aria-label={`Remove ${item.dayLabel} ${item.slot}`}
                      className="p-0.5 rounded text-[#A7B0AA] hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Optional Equipment Breakdown */}
            {selectedEquipment.length > 0 && (
              <div className="pt-2 border-t border-[#27493B] space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA]">
                  Equipment Add-ons (One-time per checkout)
                </div>
                {selectedEquipment.map((eq) => (
                  <div
                    key={eq.id}
                    className="flex items-center justify-between text-xs text-white"
                  >
                    <span>{eq.name}</span>
                    <span className="font-medium text-[#A3FF12] tabular-nums">
                      ₹{Number(eq.price).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Grand Total */}
            <div className="pt-3 border-t border-[#27493B] flex items-center justify-between">
              <div>
                <span className="text-sm font-semibold text-white">Grand Total</span>
                <div className="text-[11px] text-[#A7B0AA]">
                  {selectedSlots.length} {selectedSlots.length === 1 ? 'slot' : 'slots'}
                  {equipmentTotal > 0
                    ? ` + ₹${equipmentTotal.toLocaleString('en-IN')} gear`
                    : ''}
                </div>
              </div>
              <span className="font-serif text-2xl font-bold text-[#A3FF12] tabular-nums">
                ₹{grandTotal.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-[#172F25] border border-[#27493B] p-3.5 text-xs text-[#A7B0AA]">
            <Info className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
            <p>
              Click any <strong className="text-white">Open</strong> cell across the live rolling
              schedule (even across multiple days or arenas) to add slots to your checkout cart.
              Click a selected cell again to remove it.
            </p>
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={selectedSlots.length === 0 || isBooking}
        onClick={onConfirmAll}
        className={`mt-5 w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold transition-all ${
          selectedSlots.length > 0 && !isBooking
            ? 'bg-[#22C55E] text-[#101820] hover:bg-[#16A34A] shadow-xs cursor-pointer'
            : 'bg-[#172F25] text-[#A7B0AA]/60 border border-[#27493B] cursor-not-allowed'
        }`}
      >
        <CheckCircle2 className="w-4 h-4" />
        <span>
          {isBooking
            ? 'Submitting Batch Reservation...'
            : selectedSlots.length > 0
            ? `Proceed to Checkout (${selectedSlots.length} ${
                selectedSlots.length === 1 ? 'Slot' : 'Slots'
              }) · ₹${grandTotal.toLocaleString('en-IN')}`
            : 'Select Slots to Book'}
        </span>
      </button>
    </div>
  )
}
