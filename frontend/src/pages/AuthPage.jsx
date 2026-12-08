import { useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react'
import { HERO_TURF_IMAGE } from '../api/constants'
import { useAuth } from '../context/AuthContext'
import reserveArenaLogo from '../assets/reserve-arena-logo.png'

export default function AuthPage() {
  const { login, signup } = useAuth()
  const [mode, setMode] = useState('signin') // 'signin' | 'signup'
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Sign In state
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  // Player Sign Up state (always registers as role: 'user')
  const [signupName, setSignupName] = useState('')
  const [signupEmail, setSignupEmail] = useState('')
  const [signupPhone, setSignupPhone] = useState('')
  const [signupPassword, setSignupPassword] = useState('')

  const switchMode = (nextMode) => {
    setMode(nextMode)
    setError('')
    setShowPassword(false)
  }

  const handleSignInSubmit = async (e) => {
    e.preventDefault()
    if (isSubmitting) return
    setError('')
    setIsSubmitting(true)
    try {
      const result = await login(loginEmail, loginPassword)
      if (!result?.ok) {
        setError(result?.error || 'Unable to sign in. Please try again.')
      }
    } catch (err) {
      setError(err?.message || 'Unexpected error while signing in.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSignUpSubmit = async (e) => {
    e.preventDefault()
    if (isSubmitting) return
    setError('')
    setIsSubmitting(true)
    try {
      const result = await signup({
        name: signupName,
        email: signupEmail,
        phone: signupPhone,
        password: signupPassword,
      })
      if (!result?.ok) {
        setError(result?.error || 'Unable to create account. Please try again.')
      }
    } catch (err) {
      setError(err?.message || 'Unexpected error while creating your account.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDemoLogin = async (demoType) => {
    if (isSubmitting) return
    setError('')
    setIsSubmitting(true)
    try {
      const result =
        demoType === 'admin'
          ? await login('admin@reservearena.com', 'admin123')
          : await login('kavy@reservearena.com', 'user123')
      if (!result?.ok) {
        setError(result?.error || 'Unable to sign in.')
      }
    } catch (err) {
      setError(err?.message || 'Unexpected error during demo login.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#101820] text-white grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand Showcase Panel */}
      <aside className="lg:col-span-6 bg-[#172F25] text-white border-b lg:border-b-0 lg:border-r border-[#22C55E]/20 p-7 sm:p-10 lg:p-12 flex flex-col justify-between relative overflow-hidden">
        <div className="relative z-10 space-y-8">
          {/* Brand Wordmark */}
          <div className="flex items-center gap-3">
            <img
              src={reserveArenaLogo}
              alt="ReserveArena Logo"
              className="h-11 sm:h-12 w-auto object-contain select-none"
            />
            <div>
              <div className="font-serif text-xl tracking-tight leading-none">
                <span className="font-bold text-white">Reserve</span>
                <span className="font-normal text-[#A3FF12]">Arena</span>
              </div>
              <p className="text-[11px] text-[#A7B0AA] tracking-wide mt-1">
                Members Sports Club &amp; Court Reservations
              </p>
            </div>
          </div>

          {/* Editorial Headline */}
          <div className="max-w-lg">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#101820]/70 border border-[#22C55E]/30 text-xs font-medium text-[#A3FF12]">
              <CalendarCheck2 className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>Turf &amp; Court Club Platform</span>
            </span>
            <h1 className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-semibold text-white leading-[1.14] tracking-tight mt-4">
              Book &amp; Manage Premium Sports Arenas
            </h1>
            <p className="text-sm sm:text-base text-[#A7B0AA] leading-relaxed mt-3">
              Register as a player to reserve floodlit 5-a-side football turf, pickleball courts,
              and indoor cricket nets—or sign in as the Arena Owner to oversee facility operations.
            </p>
          </div>

          {/* Stadium Turf Photography Card */}
          <div className="rounded-2xl overflow-hidden border border-[#22C55E]/25 bg-[#101820] shadow-lg">
            <div className="relative aspect-[16/9] w-full">
              <img
                src={HERO_TURF_IMAGE}
                alt="Floodlit championship sports turf arena"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#101820]/90 via-[#101820]/30 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#A3FF12]">
                    Championship Facilities
                  </div>
                  <div className="text-sm font-semibold text-white mt-0.5">
                    Football Turf · Pickleball Courts · Box Cricket
                  </div>
                </div>
                <span className="hidden sm:inline-flex px-2.5 py-1 rounded-lg bg-[#101820]/80 backdrop-blur-xs text-xs font-semibold text-[#A3FF12] border border-[#22C55E]/30">
                  06:00 AM – 10:00 PM
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Key Platform Features */}
        <div className="relative z-10 mt-8 pt-6 border-t border-[#22C55E]/20 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-semibold text-white">Live 5-Day Matrix</div>
              <div className="text-[11px] text-[#A7B0AA] mt-0.5">
                Real-time slot availability &amp; peak rates
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-semibold text-white">Gear Add-ons</div>
              <div className="text-[11px] text-[#A7B0AA] mt-0.5">
                Match balls, paddles, kits &amp; team bibs
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-semibold text-white">Personal Passes</div>
              <div className="text-[11px] text-[#A7B0AA] mt-0.5">
                Track reservations per player account
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Authentication Card Panel */}
      <main className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md bg-[#172F25] rounded-2xl border border-[#27493B] shadow-xs p-6 sm:p-8">
          {/* Tab Switcher */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#101820] border border-[#27493B] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => switchMode('signin')}
              className={`py-2.5 px-3 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                mode === 'signin'
                  ? 'bg-[#22C55E] text-[#101820] shadow-xs'
                  : 'text-[#A7B0AA] hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => switchMode('signup')}
              className={`py-2.5 px-3 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[#22C55E] text-[#101820] shadow-xs'
                  : 'text-[#A7B0AA] hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Heading */}
          <div className="mt-6">
            <h2 className="font-serif text-2xl font-semibold text-white">
              {mode === 'signin' ? 'Welcome back to the club' : 'Create Player Account'}
            </h2>
            <p className="text-sm text-[#A7B0AA] mt-1">
              {mode === 'signin'
                ? 'Sign in with your player email or the Arena Owner account.'
                : 'Sign up as a club player to reserve courts and track your bookings.'}
            </p>
          </div>

          {/* Error Alert */}
          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 px-3.5 py-3 text-xs font-medium text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'signin' ? (
            <form onSubmit={handleSignInSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="signin-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA] mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#A7B0AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signin-email"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="kavy@reservearena.com"
                    className="w-full rounded-xl border border-[#27493B] bg-[#101820] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-[#A7B0AA]/60 focus:border-[#22C55E] focus:ring-2 focus:ring-[#A3FF12]/20 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signin-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#A7B0AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-[#27493B] bg-[#101820] pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-[#A7B0AA]/60 focus:border-[#22C55E] focus:ring-2 focus:ring-[#A3FF12]/20 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A7B0AA] hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#22C55E] px-4 py-3 text-sm font-semibold text-[#101820] hover:bg-[#16A34A] disabled:opacity-60 transition-colors shadow-xs cursor-pointer"
              >
                <span>{isSubmitting ? 'Signing In...' : 'Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {/* 1-Click Quick Test Access */}
              <div className="pt-4 mt-4 border-t border-[#27493B]">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA] text-center mb-3">
                  Quick Test Access
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleDemoLogin('user')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#27493B] bg-[#101820] px-3 py-2.5 text-xs font-semibold text-white hover:border-[#22C55E] hover:text-[#A3FF12] transition-all cursor-pointer"
                  >
                    <User className="w-3.5 h-3.5 text-[#22C55E]" />
                    <span>Demo Player Login</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDemoLogin('admin')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#27493B] bg-[#101820] px-3 py-2.5 text-xs font-semibold text-white hover:border-[#22C55E] hover:text-[#A3FF12] transition-all cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#A3FF12]" />
                    <span>Owner Admin Login</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#A7B0AA] text-center mt-3">
                  Players: kavy@reservearena.com / rohan@reservearena.com (user123)
                  <br />
                  Owner: admin@reservearena.com (admin123)
                </p>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSignUpSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="signup-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA] mb-1.5"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#A7B0AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-name"
                    type="text"
                    required
                    value={signupName}
                    onChange={(e) => setSignupName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full rounded-xl border border-[#27493B] bg-[#101820] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-[#A7B0AA]/60 focus:border-[#22C55E] focus:ring-2 focus:ring-[#A3FF12]/20 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA] mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#A7B0AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-email"
                    type="email"
                    required
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#27493B] bg-[#101820] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-[#A7B0AA]/60 focus:border-[#22C55E] focus:ring-2 focus:ring-[#A3FF12]/20 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signup-phone"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA] mb-1.5"
                >
                  Mobile Phone Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#A7B0AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-phone"
                    type="tel"
                    required
                    value={signupPhone}
                    onChange={(e) => setSignupPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl border border-[#27493B] bg-[#101820] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-[#A7B0AA]/60 focus:border-[#22C55E] focus:ring-2 focus:ring-[#A3FF12]/20 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#A7B0AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-xl border border-[#27493B] bg-[#101820] pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-[#A7B0AA]/60 focus:border-[#22C55E] focus:ring-2 focus:ring-[#A3FF12]/20 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A7B0AA] hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Single-Owner Security Note */}
              <div className="flex items-start gap-2.5 rounded-xl bg-[#101820] border border-[#27493B] px-3.5 py-3 text-xs text-[#A7B0AA]">
                <ShieldAlert className="w-4 h-4 text-[#A3FF12] shrink-0 mt-0.5" />
                <span>
                  Administrator access is restricted to the single verified Arena Owner account.
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#22C55E] px-4 py-3 text-sm font-semibold text-[#101820] hover:bg-[#16A34A] disabled:opacity-60 transition-colors shadow-xs cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{isSubmitting ? 'Creating Account...' : 'Create Player Account'}</span>
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
