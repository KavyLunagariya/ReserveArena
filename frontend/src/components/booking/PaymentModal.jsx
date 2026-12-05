import React, { useState, useEffect } from 'react';
import {
  X,
  Trash2,
  Phone,
  User,
  CreditCard,
  QrCode,
  Banknote,
  ShieldCheck,
  Calendar,
  Clock,
  Package,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

const PAYMENT_METHODS = [
  {
    id: 'UPI / QR',
    label: 'UPI / QR',
    subtitle: 'Instant GPay, PhonePe, Paytm scan',
    icon: QrCode,
  },
  {
    id: 'Credit / Debit Card',
    label: 'Credit / Debit Card',
    subtitle: 'Visa, Mastercard, RuPay encrypted',
    icon: CreditCard,
  },
  {
    id: 'Pay at Turf Counter',
    label: 'Pay at Turf Counter',
    subtitle: 'Hold slot & pay cash/UPI on arrival',
    icon: Banknote,
  },
];

export default function PaymentModal({
  isOpen,
  onClose,
  selectedSlots = [],
  onRemoveSlot,
  selectedEquipment = [],
  equipmentList = [],
  currentUser,
  onConfirmBooking,
  isSubmitting = false,
  errorMessage = '',
}) {
  const [userPhone, setUserPhone] = useState(currentUser?.phone || '');
  const [paymentMethod, setPaymentMethod] = useState('UPI / QR');
  const [paymentRef, setPaymentRef] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setUserPhone((prev) => prev || currentUser?.phone || '');
      setPaymentRef(`PAY-${Date.now()}`);
      setLocalError('');
    }
  }, [isOpen, currentUser?.phone]);

  if (!isOpen) return null;

  const slotTotal = selectedSlots.reduce(
    (sum, item) => sum + Number(item.price || 0),
    0
  );

  const selectedEquipmentItems = (selectedEquipment || []).map((eq) =>
    typeof eq === 'string'
      ? equipmentList.find((item) => item.name === eq || String(item.id) === eq) || {
          id: eq,
          name: eq,
          price: 0,
        }
      : eq
  );
  const equipmentPerSlotTotal = selectedEquipmentItems.reduce(
    (sum, eq) => sum + Number(eq?.price || 0),
    0
  );
  const totalEquipmentCharge = equipmentPerSlotTotal * selectedSlots.length;
  const grandTotal = slotTotal + totalEquipmentCharge;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');

    const trimmedPhone = String(userPhone || '').trim();
    const digitsOnly = trimmedPhone.replace(/\D/g, '');
    if (digitsOnly.length < 10) {
      setLocalError('Please enter a valid 10-digit mobile phone number.');
      return;
    }

    if (selectedSlots.length === 0) {
      setLocalError('Please keep at least one slot selected to complete booking.');
      return;
    }

    await onConfirmBooking({
      userPhone: trimmedPhone,
      paymentMethod,
      paymentRef: paymentRef || `PAY-${Date.now()}`,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#101820]/80 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
    >
      <div className="bg-[#172F25] text-white rounded-2xl border border-[#22C55E]/30 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 bg-[#101820] border-b border-[#27493B] flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#A3FF12]">
              Pre-Checkout Verification
            </p>
            <h2
              id="payment-modal-title"
              className="font-serif text-xl font-semibold text-white mt-0.5"
            >
              Review &amp; Pay
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close payment modal"
            className="p-2 rounded-lg text-[#A7B0AA] hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Selected Slots Cross-Check */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]">
                Selected Slots ({selectedSlots.length})
              </h3>
              <span className="text-xs text-[#A7B0AA]">
                Cross-check dates &amp; timings before locking
              </span>
            </div>

            {selectedSlots.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-[#27493B] bg-[#101820] text-center text-sm text-[#A7B0AA]">
                All slots were removed. Close this modal or select a slot to continue.
              </div>
            ) : (
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {selectedSlots.map((item) => {
                  const slotKey = `${item.arenaId}-${item.date}-${item.slot}`;
                  return (
                    <div
                      key={slotKey}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#101820] border border-[#27493B]"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {item.arenaName}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#A7B0AA] mt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-[#22C55E]" />
                            {item.dayLabel || item.date}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-[#A3FF12]" />
                            {item.slot}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-semibold text-[#A3FF12]">
                          ₹{Number(item.price || 0).toLocaleString('en-IN')}
                        </span>
                        {onRemoveSlot && (
                          <button
                            type="button"
                            onClick={() => onRemoveSlot(item.key || item)}
                            disabled={isSubmitting}
                            title="Remove this slot"
                            aria-label={`Remove ${item.arenaName} ${item.slot}`}
                            className="p-1.5 rounded-lg text-[#A7B0AA] hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Player Contact Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA] mb-1.5">
                Player Name
              </label>
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#27493B] bg-[#101820] text-sm text-white font-medium">
                <User className="w-4 h-4 text-[#22C55E] shrink-0" />
                <span className="truncate">{currentUser?.name || 'Player'}</span>
              </div>
            </div>

            <div>
              <label
                htmlFor="checkout-phone"
                className="block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA] mb-1.5"
              >
                Mobile Phone Number <span className="text-[#A3FF12]">*</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#A7B0AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="checkout-phone"
                  type="tel"
                  required
                  value={userPhone}
                  onChange={(e) => setUserPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#27493B] bg-[#101820] text-sm text-white placeholder:text-[#A7B0AA]/60 focus:outline-none focus:ring-2 focus:ring-[#A3FF12]/25 focus:border-[#22C55E]"
                />
              </div>
            </div>
          </div>

          {/* Equipment & Price Breakdown */}
          <div className="p-4 rounded-xl bg-[#101820] border border-[#27493B] space-y-2">
            <div className="flex items-center justify-between text-xs text-[#A7B0AA]">
              <span>
                Turf Slots Subtotal ({selectedSlots.length}{' '}
                {selectedSlots.length === 1 ? 'slot' : 'slots'})
              </span>
              <span className="font-semibold text-white">
                ₹{slotTotal.toLocaleString('en-IN')}
              </span>
            </div>

            <div className="flex items-start justify-between text-xs text-[#A7B0AA] gap-2">
              <span className="inline-flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                <span>
                  Equipment Add-ons:{' '}
                  {selectedEquipmentItems.length > 0
                    ? selectedEquipmentItems.map((eq) => eq.name).join(', ')
                    : 'None'}
                </span>
              </span>
              <span className="font-semibold text-white shrink-0">
                ₹{totalEquipmentCharge.toLocaleString('en-IN')}
              </span>
            </div>

            <div className="pt-2 border-t border-[#27493B] flex items-center justify-between">
              <span className="text-sm font-semibold text-white">
                Grand Total
              </span>
              <span className="font-serif text-xl font-bold text-[#A3FF12]">
                ₹{grandTotal.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]">
                Payment Method
              </h3>
              <span className="text-[11px] font-mono text-[#A3FF12] bg-[#101820] border border-[#27493B] px-2 py-0.5 rounded-md">
                Ref: {paymentRef}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PAYMENT_METHODS.map((method) => {
                const Icon = method.icon;
                const active = paymentMethod === method.id;
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setPaymentMethod(method.id)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[#22C55E] bg-[#22C55E] text-[#101820] shadow-xs'
                        : 'border-[#27493B] bg-[#101820] text-white hover:border-[#22C55E]/60'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 mb-1.5 ${
                        active ? 'text-[#101820]' : 'text-[#22C55E]'
                      }`}
                    />
                    <p className="text-xs font-semibold leading-tight">
                      {method.label}
                    </p>
                    <p
                      className={`text-[11px] mt-0.5 leading-snug ${
                        active ? 'text-[#101820]/80' : 'text-[#A7B0AA]'
                      }`}
                    >
                      {method.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {(localError || errorMessage) && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{localError || errorMessage}</span>
            </div>
          )}

          {/* Actions */}
          <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-between gap-3 border-t border-[#27493B]">
            <div className="inline-flex items-center gap-1.5 text-xs text-[#A7B0AA]">
              <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
              <span>Instant lock &amp; Admin verification</span>
            </div>

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-[#27493B] bg-[#101820] text-sm font-medium text-[#A7B0AA] hover:text-white hover:border-[#22C55E]/50 transition-colors cursor-pointer disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={isSubmitting || selectedSlots.length === 0}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-[#101820] text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? 'Locking Slots...'
                    : `Confirm & Complete Booking · ₹${grandTotal.toLocaleString('en-IN')}`}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
