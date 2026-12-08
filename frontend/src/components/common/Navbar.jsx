import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  CalendarCheck2,
  CalendarDays,
  CheckCheck,
  LayoutGrid,
  LogOut,
  ShieldCheck,
  Ticket,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import reserveArenaLogo from '../../assets/reserve-arena-logo.png'

export default function Navbar({
  activeTab,
  onTabChange,
  userBookingCount = 0,
  confirmedBookingCount = 0,
  adminNotifications = [],
  unreadNotificationCount = 0,
  onMarkNotificationsRead,
}) {
  const { currentUser, logout } = useAuth()
  const isAdmin = currentUser?.role === 'admin'
  const displayName = isAdmin ? 'Arena Owner' : currentUser?.name || 'Member'
  const [bellOpen, setBellOpen] = useState(false)
  const bellRef = useRef(null)

  useEffect(() => {
    if (!bellOpen) return undefined
    const handleClickOutside = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [bellOpen])

  const navTabs = [
    { id: 'arenas', label: 'Arenas', icon: LayoutGrid },
    { id: 'schedule', label: 'Schedule', icon: CalendarDays },
    {
      id: 'bookings',
      label: isAdmin ? 'Booked Slots' : 'My Bookings',
      icon: isAdmin ? CalendarCheck2 : Ticket,
      badge: isAdmin ? confirmedBookingCount : userBookingCount,
    },
  ]

  if (isAdmin) {
    navTabs.push({ id: 'admin', label: 'Admin Portal', icon: ShieldCheck })
  }

  return (
    <header className="sticky top-0 z-40 w-full bg-[#172F25] text-white border-b border-[#22C55E]/20 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 h-16">
          {/* Brand Emblem & Wordmark */}
          <button
            type="button"
            onClick={() => onTabChange('arenas')}
            aria-label="ReserveArena Home"
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A3FF12]"
          >
            <img
              src={reserveArenaLogo}
              alt="ReserveArena Logo"
              className="h-10 sm:h-11 w-auto object-contain select-none"
            />
            <span className="text-lg sm:text-xl font-bold tracking-tight text-white">
              Reserve<span className="text-[#A3FF12]">Arena</span>
            </span>
          </button>

          {/* Navigation Tabs */}
          <nav className="flex items-center gap-4 lg:gap-6 text-sm overflow-x-auto">
            {navTabs.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#22C55E]/20 text-[#A3FF12] border border-[#22C55E]/40'
                      : 'text-[#A7B0AA] hover:text-white hover:bg-white/8'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span
                      className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-semibold ${
                        isActive
                          ? 'bg-[#22C55E] text-[#101820]'
                          : 'bg-[#101820]/70 text-white'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          {/* Right User Info, Admin Notification Bell & Log Out */}
          <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
            {isAdmin && (
              <div className="relative" ref={bellRef}>
                <button
                  type="button"
                  onClick={() => {
                    setBellOpen((prev) => !prev)
                    if (!bellOpen && unreadNotificationCount > 0) {
                      onMarkNotificationsRead?.()
                    }
                  }}
                  aria-label="Booking notifications"
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#22C55E]/25 bg-[#101820]/60 text-white hover:bg-[#101820] transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotificationCount > 0 && (
                    <span className="absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#A3FF12] text-[10px] font-bold text-[#101820] shadow-xs">
                      {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[#22C55E]/30 bg-[#172F25] text-white shadow-xl overflow-hidden z-50 whitespace-normal">
                    <div className="flex items-center justify-between bg-[#101820] border-b border-[#27493B] px-4 py-3">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-white">
                          Live Booking Alerts
                        </div>
                        <div className="text-[11px] text-[#A7B0AA]">
                          {adminNotifications.length} pending or recent alert(s)
                        </div>
                      </div>
                      {adminNotifications.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onMarkNotificationsRead?.()}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A3FF12] hover:text-[#22C55E] cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          <span>Mark read</span>
                        </button>
                      )}
                    </div>

                    <div className="max-h-72 overflow-y-auto divide-y divide-[#27493B]">
                      {adminNotifications.length === 0 ? (
                        <div className="px-4 py-6 text-center text-xs text-[#A7B0AA]">
                          No new pending booking alerts right now.
                        </div>
                      ) : (
                        adminNotifications.map((notif) => (
                          <div key={notif.id} className="px-4 py-3 hover:bg-[#101820]/50 transition-colors">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-white">
                                {notif.playerName}
                                {notif.playerPhone ? (
                                  <span className="ml-1 font-normal text-[#A7B0AA]">
                                    ({notif.playerPhone})
                                  </span>
                                ) : null}
                              </p>
                              <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/40">
                                Pending
                              </span>
                            </div>
                            <p className="text-xs text-[#A7B0AA] mt-0.5">
                              {notif.arenaName} · {notif.date} · {notif.slot}
                            </p>
                            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#A7B0AA]">
                              <span>
                                {notif.paymentMethod} · ₹{Number(notif.amount || 0).toLocaleString('en-IN')}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setBellOpen(false)
                                  onTabChange('admin')
                                }}
                                className="font-semibold text-[#A3FF12] hover:underline cursor-pointer"
                              >
                                Review →
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="hidden md:flex items-center gap-2 pr-1">
              <span className="text-xs font-semibold text-white whitespace-nowrap">
                {displayName}
              </span>
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${
                  isAdmin
                    ? 'bg-[#22C55E] text-[#101820]'
                    : 'bg-[#101820]/80 text-[#A3FF12] border border-[#22C55E]/30'
                }`}
              >
                {isAdmin ? 'OWNER ADMIN' : 'PLAYER'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                onTabChange('arenas')
                logout()
              }}
              aria-label="Log Out"
              title="Log Out"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#22C55E]/25 bg-[#101820]/50 text-xs font-semibold text-[#A7B0AA] hover:bg-[#101820] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Log Out</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
