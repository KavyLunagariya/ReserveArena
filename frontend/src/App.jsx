import { useCallback, useEffect, useRef, useState } from 'react'
import { BellRing, X } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  apiClient,
  normalizeArena,
  normalizeBooking,
  normalizeEquipment,
} from './api/client'
import Navbar from './components/common/Navbar'
import ChatWidget from './components/chatbot/ChatWidget'
import { AuthProvider, useAuth } from './context/AuthContext'
import AdminPage from './pages/AdminPage'
import AuthPage from './pages/AuthPage'
import HomePage from './pages/HomePage'
import { getNowIST } from './utils/timeUtils'

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    const osc1 = ctx.createOscillator()
    const gain1 = ctx.createGain()
    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(587.33, now)
    osc1.frequency.setValueAtTime(880, now + 0.12)
    gain1.gain.setValueAtTime(0.001, now)
    gain1.gain.exponentialRampToValueAtTime(0.14, now + 0.03)
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.42)

    osc1.connect(gain1)
    gain1.connect(ctx.destination)
    osc1.start(now)
    osc1.stop(now + 0.45)
    osc1.onended = () => {
      ctx.close().catch(() => {})
    }
  } catch {
    // Ignore browser autoplay restrictions
  }
}

function ArenaShell() {
  const { currentUser } = useAuth()
  const [arenas, setArenas] = useState([])
  const [equipmentList, setEquipmentList] = useState([])
  const [bookings, setBookings] = useState([])
  const [holds, setHolds] = useState([])
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0)
  const [lastSyncIST, setLastSyncIST] = useState('')
  const [expenses, setExpenses] = useState([])
  const [isLoadingData, setIsLoadingData] = useState(true)
  const [activeTab, setActiveTab] = useState('arenas')
  const [selectedArenaId, setSelectedArenaId] = useState(null)
  const [highlightedSlotRange, setHighlightedSlotRange] = useState('')
  const [adminNotifications, setAdminNotifications] = useState([])
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0)
  const knownPendingIdsRef = useRef(null)
  const knownPlayerStatusesRef = useRef(null)
  const previousUserIdRef = useRef(null)

  const syncHoldsSnapshot = useCallback((holdsData, serverNowIso) => {
    setHolds(Array.isArray(holdsData) ? holdsData : [])
    if (serverNowIso) {
      const serverMs = Date.parse(serverNowIso)
      if (!Number.isNaN(serverMs)) {
        setServerClockOffsetMs(serverMs - Date.now())
      }
    }
  }, [])

  const fetchClubData = useCallback(
    async ({ silent = false } = {}) => {
      if (!currentUser?.id) return
      if (!silent) {
        setIsLoadingData(true)
      }
      try {
        const requests = [
          apiClient.get('/arenas'),
          apiClient.get('/bookings'),
          apiClient.get('/holds'),
        ]
        if (currentUser?.role === 'admin') {
          requests.push(apiClient.get('/admin/expenses'))
        }

        const [arenasRes, bookingsRes, holdsRes, expensesRes] = await Promise.all(requests)
        const rawArenas = arenasRes.data?.arenas || []
        const rawEquipment = arenasRes.data?.equipment || []
        const normalizedArenas = rawArenas.map(normalizeArena)
        const normalizedBookings = (bookingsRes.data || []).map((b) =>
          normalizeBooking(b, normalizedArenas)
        )

        setArenas(normalizedArenas)
        setEquipmentList(rawEquipment.map(normalizeEquipment))
        setBookings(normalizedBookings)
        syncHoldsSnapshot(holdsRes.data?.holds, holdsRes.data?.serverNow)
        setLastSyncIST(getNowIST().formattedTime)
        if (expensesRes) {
          setExpenses(expensesRes.data || [])
        }

        if (currentUser?.role !== 'admin') {
          const myBookings = normalizedBookings.filter(
            (b) => String(b.userId) === String(currentUser.id)
          )
          const nextMap = new Map()
          myBookings.forEach((b) => {
            const key = String(b._id || b.id || b.displayId)
            nextMap.set(key, String(b.status || 'pending').toLowerCase())
          })

          if (knownPlayerStatusesRef.current === null) {
            knownPlayerStatusesRef.current = nextMap
          } else {
            myBookings.forEach((b) => {
              const key = String(b._id || b.id || b.displayId)
              const prevStatus = knownPlayerStatusesRef.current.get(key)
              const currStatus = String(b.status || 'pending').toLowerCase()
              const code = b.displayId || (typeof b.id === 'number' ? `BK-${1040 + b.id}` : `#${b.id}`)
              if (prevStatus && prevStatus !== currStatus) {
                if (currStatus === 'confirmed') {
                  toast.success(`Booking ${code} was just CONFIRMED by Admin!`, {
                    duration: 5000,
                  })
                  playNotificationChime()
                } else if (currStatus === 'cancelled') {
                  toast.error(`Booking ${code} was CANCELLED by Admin.`, {
                    duration: 5000,
                  })
                }
              }
            })
            knownPlayerStatusesRef.current = nextMap
          }
        }

        if (currentUser?.role === 'admin') {
          const pendingBookings = normalizedBookings.filter(
            (b) => String(b.status || '').toLowerCase() === 'pending'
          )
          const getKey = (b) => String(b._id || b.id || b.displayId)

          if (knownPendingIdsRef.current === null) {
            knownPendingIdsRef.current = new Set(pendingBookings.map(getKey))
          } else {
            const newlyArrived = pendingBookings.filter(
              (b) => !knownPendingIdsRef.current.has(getKey(b))
            )
            if (newlyArrived.length > 0) {
              newlyArrived.forEach((b) => knownPendingIdsRef.current.add(getKey(b)))

              const nowLabel = new Date().toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              })
              const createdNotes = newlyArrived.map((b) => ({
                id: `${getKey(b)}-${Date.now()}`,
                bookingId: getKey(b),
                playerName: b.userName || 'Player',
                playerPhone: b.userPhone || '',
                arenaName: b.arenaName,
                date: b.dateLabel || b.dateKey,
                slot: b.timeSlot,
                paymentMethod: b.paymentMethod || 'UPI',
                amount: b.totalPrice ?? b.amount ?? 0,
                timeLabel: nowLabel,
              }))

              setAdminNotifications((prev) => [...createdNotes, ...prev].slice(0, 20))
              setUnreadNotificationCount((prev) => prev + newlyArrived.length)

              toast('New booking received — list updated', {
                duration: 4500,
              })

              const latest = newlyArrived[0]
              const alertMessage = `New Booking: ${latest.userName || 'Player'}${
                latest.userPhone ? ` (${latest.userPhone})` : ''
              } booked ${latest.arenaName} · ${latest.dateLabel || latest.dateKey} at ${
                latest.timeSlot
              }`

              toast.custom(
                (t) => (
                  <div className="max-w-md w-full rounded-xl bg-[#172F25] text-white border-2 border-[#22C55E] shadow-2xl px-4 py-3.5 flex items-start gap-3">
                    <div className="p-2 rounded-lg bg-[#22C55E]/15 text-[#A3FF12] shrink-0">
                      <BellRing className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#A3FF12]">
                        Live Booking Alert
                      </p>
                      <p className="text-xs sm:text-sm font-medium text-white mt-0.5 leading-snug">
                        {alertMessage}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('admin')
                            setUnreadNotificationCount(0)
                            toast.dismiss(t.id)
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#22C55E] text-[#101820] text-[11px] font-bold hover:bg-[#A3FF12] cursor-pointer"
                        >
                          Review in Admin Portal
                        </button>
                        <button
                          type="button"
                          onClick={() => toast.dismiss(t.id)}
                          className="px-2 py-1 rounded-lg text-[11px] font-medium text-[#A7B0AA] hover:text-white cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toast.dismiss(t.id)}
                      className="text-[#A7B0AA] hover:text-white cursor-pointer"
                      aria-label="Close live alert"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ),
                { duration: 6000 }
              )
              playNotificationChime()
            }
          }
        }
      } catch {
        // Backend unreachable
      } finally {
        if (!silent) {
          setIsLoadingData(false)
        }
      }
    },
    [currentUser?.id, currentUser?.role, syncHoldsSnapshot]
  )

  // Initial fetch when signed in + silent 15-second live background sync (pauses when tab hidden)
  useEffect(() => {
    const prevUserId = previousUserIdRef.current
    if (!currentUser) {
      if (prevUserId) {
        apiClient.delete(`/holds/user/${prevUserId}`).catch(() => {})
      }
      previousUserIdRef.current = null
      setActiveTab('arenas')
      setSelectedArenaId(null)
      setHighlightedSlotRange('')
      setBookings([])
      setHolds([])
      setLastSyncIST('')
      setExpenses([])
      setAdminNotifications([])
      setUnreadNotificationCount(0)
      knownPendingIdsRef.current = null
      knownPlayerStatusesRef.current = null
      return undefined
    }
    previousUserIdRef.current = currentUser.id
    if (currentUser?.role !== 'admin') {
      knownPendingIdsRef.current = null
      setAdminNotifications([])
      setUnreadNotificationCount(0)
    } else {
      knownPlayerStatusesRef.current = null
    }
    fetchClubData({ silent: false })
    const intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      fetchClubData({ silent: true })
    }, 15000)

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        fetchClubData({ silent: true })
      }
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }
    return () => {
      clearInterval(intervalId)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    }
  }, [currentUser, fetchClubData])

  const handleAcquireHold = useCallback(
    async (holdPayload) => {
      if (!currentUser?.id) {
        return { ok: false, error: 'Please sign in to lock slots.' }
      }
      try {
        const { data } = await apiClient.post('/holds', {
          ...holdPayload,
          userId: currentUser.id,
          userName: currentUser.name,
        })
        if (data?.serverNow) {
          const serverMs = Date.parse(data.serverNow)
          if (!Number.isNaN(serverMs)) {
            setServerClockOffsetMs(serverMs - Date.now())
          }
        }
        const addedHolds = Array.isArray(data?.holds) ? data.holds : []
        if (addedHolds.length > 0) {
          setHolds((prev) => {
            const addedKeys = new Set(
              addedHolds.map((h) => `${h.arenaId}__${h.date}__${h.slot}`)
            )
            const retained = prev.filter(
              (h) => !addedKeys.has(`${h.arenaId}__${h.date}__${h.slot}`)
            )
            return [...retained, ...addedHolds]
          })
        }
        return { ok: true, expiresAt: data?.expiresAt, holds: addedHolds }
      } catch (err) {
        const message =
          err.response?.data?.error ||
          err.response?.data?.detail ||
          'Could not temporarily lock this slot.'
        fetchClubData({ silent: true })
        return { ok: false, error: message, status: err.response?.status }
      }
    },
    [currentUser?.id, currentUser?.name, fetchClubData]
  )

  const handleReleaseHold = useCallback(
    async (holdPayload) => {
      if (!currentUser?.id) return
      const targetSlots = Array.isArray(holdPayload?.slots)
        ? holdPayload.slots
        : holdPayload?.slot
        ? [holdPayload.slot]
        : []
      setHolds((prev) =>
        prev.filter(
          (h) =>
            !(
              Number(h.arenaId) === Number(holdPayload.arenaId) &&
              h.date === holdPayload.date &&
              Number(h.holderUserId) === Number(currentUser.id) &&
              (targetSlots.length === 0 || targetSlots.includes(h.slot))
            )
        )
      )
      try {
        await apiClient.delete('/holds', {
          data: {
            ...holdPayload,
            userId: currentUser.id,
          },
        })
      } catch {
        // Ignore release network error; TTL expires automatically
      }
    },
    [currentUser?.id]
  )

  const handleClearUserHolds = useCallback(async () => {
    if (!currentUser?.id) return
    setHolds((prev) =>
      prev.filter((h) => Number(h.holderUserId) !== Number(currentUser.id))
    )
    try {
      await apiClient.delete(`/holds/user/${currentUser.id}`)
    } catch {
      // Ignore network failure; TTL cleans up automatically
    }
  }, [currentUser?.id])

  const handleSelectArenaAndSchedule = useCallback((actionOrArenaId, maybeSlot) => {
    const isActionObj =
      actionOrArenaId && typeof actionOrArenaId === 'object'
    const arenaId = isActionObj ? actionOrArenaId.arenaId : actionOrArenaId
    const preselectSlot = isActionObj
      ? actionOrArenaId.preselectSlot
      : maybeSlot

    if (arenaId !== undefined && arenaId !== null) {
      setSelectedArenaId(Number(arenaId))
    }
    if (preselectSlot) {
      setHighlightedSlotRange(preselectSlot)
    } else {
      setHighlightedSlotRange('')
    }

    setActiveTab('schedule')
    setTimeout(() => {
      const slotEl = preselectSlot
        ? document.querySelector(`[data-slot-range="${preselectSlot}"]`)
        : null
      if (slotEl) {
        slotEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
      } else {
        const el = document.getElementById('schedule-section')
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      }
    }, 100)

    if (preselectSlot) {
      setTimeout(() => {
        setHighlightedSlotRange((prev) =>
          prev === preselectSlot ? '' : prev
        )
      }, 5000)
    }
  }, [])

  if (!currentUser) {
    return <AuthPage />
  }

  const effectiveTab =
    activeTab === 'admin' && currentUser?.role !== 'admin' ? 'arenas' : activeTab

  const userBookingCount = bookings.filter(
    (b) =>
      String(b.userId) === String(currentUser?.id ?? '') &&
      String(b.status || '').toLowerCase() !== 'cancelled'
  ).length

  const confirmedBookingCount = bookings.filter(
    (b) => String(b.status || '').toLowerCase() === 'confirmed'
  ).length

  const handleConfirmBatchBooking = async ({
    items,
    equipment,
    userPhone,
    paymentMethod,
    paymentRef,
  }) => {
    if (!currentUser?.id) {
      return { ok: false, error: 'Session expired. Please sign in again.' }
    }
    try {
      const { data } = await apiClient.post('/bookings/batch', {
        userId: currentUser?.id,
        userName: currentUser?.name || 'Player',
        userEmail: currentUser?.email || '',
        userPhone: userPhone || currentUser?.phone || '',
        paymentMethod: paymentMethod || 'UPI / QR',
        paymentRef: paymentRef || '',
        items,
        equipment,
      })
      const recipientEmail =
        data?.recipientEmail || currentUser?.email || ''
      const createdList = (data.bookings || []).map((b) =>
        normalizeBooking(
          {
            ...b,
            userName: currentUser?.name || 'Player',
            userPhone: userPhone || currentUser?.phone || '',
            userEmail: recipientEmail,
          },
          arenas
        )
      )
      setBookings((prev) => [...createdList, ...prev])
      fetchClubData({ silent: true })

      if (data?.emailSent === true) {
        toast.success(`Email delivered to ${recipientEmail}!`)
      } else {
        toast.error(
          `Booking saved, but email failed: ${data?.emailError || 'SMTP delivery failed'}`
        )
      }
      setTimeout(() => {
        setActiveTab('bookings')
      }, 650)

      return {
        ok: true,
        batchId: data.batchId,
        totalAmount: data.totalAmount,
        emailSent: Boolean(data.emailSent),
        emailError: data?.emailError || null,
        recipientEmail,
        bookings: createdList,
      }
    } catch (err) {
      if (err.response?.status === 409) {
        fetchClubData({ silent: true })
      }
      const message =
        err.response?.data?.detail ||
        (err.response
          ? 'Could not complete batch reservation.'
          : 'Unable to reach ReserveArena backend at http://localhost:8000.')
      toast.error(message)
      return { ok: false, error: message }
    }
  }

  const handleUpdateBookingStatus = async (bookingId, nextStatus) => {
    try {
      const { data } = await apiClient.patch(
        `/admin/bookings/${encodeURIComponent(bookingId)}/status`,
        { status: nextStatus }
      )
      const bookingPayload = data?.booking || data
      const updated = normalizeBooking(bookingPayload, arenas)
      setBookings((prev) =>
        prev.map((b) =>
          (b._id && updated._id && b._id === updated._id) || b.id === updated.id
            ? updated
            : b
        )
      )
      fetchClubData({ silent: true })

      const recipientEmail =
        data?.recipientEmail || bookingPayload?.userEmail || ''

      const statusWord =
        String(nextStatus).toLowerCase() === 'confirmed'
          ? 'confirmed'
          : 'cancelled'

      if (data?.emailSent === true) {
        toast.success(`Booking ${statusWord}! Email sent to ${recipientEmail}`)
      } else {
        toast.error(
          `Status updated, but email failed: ${
            data?.emailError || 'No player email on booking'
          }`
        )
      }

      return {
        ok: true,
        emailSent: Boolean(data?.emailSent),
        emailError: data?.emailError || null,
        recipientEmail,
        booking: updated,
      }
    } catch (err) {
      const message =
        err.response?.data?.detail ||
        (err.response
          ? 'Could not update booking status.'
          : 'Unable to reach ReserveArena backend at http://localhost:8000.')
      toast.error(message)
      return { ok: false, error: message }
    }
  }

  const handleAddExpense = async (expensePayload) => {
    try {
      const { data } = await apiClient.post('/admin/expenses', expensePayload)
      setExpenses((prev) => [data, ...prev])
      fetchClubData({ silent: true })
      toast.success('Expense Recorded')
      return { ok: true, expense: data }
    } catch (err) {
      const message =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        (err.response
          ? 'Could not save expense.'
          : 'Unable to reach ReserveArena backend at http://localhost:8000.')
      toast.error(message)
      return { ok: false, error: message }
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#101820] text-white">
      <Navbar
        activeTab={effectiveTab}
        onTabChange={setActiveTab}
        userBookingCount={userBookingCount}
        confirmedBookingCount={confirmedBookingCount}
        adminNotifications={adminNotifications}
        unreadNotificationCount={unreadNotificationCount}
        onMarkNotificationsRead={() => setUnreadNotificationCount(0)}
      />

      <div className="flex-1">
        {effectiveTab === 'admin' && currentUser?.role === 'admin' ? (
          <AdminPage
            bookings={bookings}
            expenses={expenses}
            onAddExpense={handleAddExpense}
            onUpdateBookingStatus={handleUpdateBookingStatus}
            onBackToBooking={() => setActiveTab('arenas')}
          />
        ) : (
          <HomePage
            key={currentUser?.id || 'guest'}
            activeTab={effectiveTab}
            onTabChange={setActiveTab}
            arenas={arenas}
            equipmentList={equipmentList}
            bookings={bookings}
            holds={holds}
            serverClockOffsetMs={serverClockOffsetMs}
            lastSyncIST={lastSyncIST}
            onAcquireHold={handleAcquireHold}
            onReleaseHold={handleReleaseHold}
            onClearUserHolds={handleClearUserHolds}
            isLoadingData={isLoadingData}
            selectedArenaId={selectedArenaId}
            onSelectArena={setSelectedArenaId}
            highlightedSlotRange={highlightedSlotRange}
            onConfirmBatchBooking={handleConfirmBatchBooking}
            onUpdateBookingStatus={handleUpdateBookingStatus}
          />
        )}
      </div>

      <footer className="border-t border-[#27493B] bg-[#172F25]/70 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#A7B0AA]">
          <div className="font-semibold text-white">
            ReserveArena · Sports Turf &amp; Court Club
          </div>
          <div>Open Daily 06:00 AM – 10:00 PM · All prices inclusive of GST</div>
        </div>
      </footer>

      <ChatWidget
        key={`chat-${currentUser?.id || 'guest'}`}
        onSelectArenaAndSchedule={handleSelectArenaAndSchedule}
        onNavigateTab={setActiveTab}
      />
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <ArenaShell />
    </AuthProvider>
  )
}
