import { createContext, useCallback, useContext, useState } from 'react'
import toast from 'react-hot-toast'
import { apiClient, USER_STORAGE_KEY } from '../api/client'

function normalizeAuthUser(rawUser) {
  if (!rawUser || typeof rawUser !== 'object') return null
  const numericId = Number(rawUser.id ?? rawUser.userId ?? rawUser.user_id)
  if (!Number.isFinite(numericId) || numericId <= 0) return null

  const name = String(rawUser.name || 'Member').trim() || 'Member'
  const email = String(rawUser.email || '').trim().toLowerCase()
  const role = rawUser.role === 'admin' ? 'admin' : 'user'
  const phone = String(rawUser.phone || '').trim()

  return {
    id: numericId,
    name,
    email,
    phone,
    role,
    title: rawUser.title || (role === 'admin' ? 'Owner Admin' : 'Club Member'),
    initials: rawUser.initials || name.slice(0, 2).toUpperCase(),
  }
}

function loadStoredUser() {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    if (!raw) return null
    const parsed = normalizeAuthUser(JSON.parse(raw))
    if (!parsed) {
      localStorage.removeItem(USER_STORAGE_KEY)
      return null
    }
    if (
      parsed.role === 'admin' &&
      parsed.email !== 'admin@reservearena.com'
    ) {
      localStorage.removeItem(USER_STORAGE_KEY)
      return null
    }
    return parsed
  } catch {
    return null
  }
}

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(loadStoredUser)

  const persistCurrentUser = useCallback((user) => {
    const normalized = user ? normalizeAuthUser(user) : null
    setCurrentUser(normalized)
    try {
      if (normalized) {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(normalized))
      } else {
        localStorage.removeItem(USER_STORAGE_KEY)
        localStorage.removeItem('token')
      }
    } catch {
      // Ignore storage quota errors
    }
    return normalized
  }, [])

  const login = async (email, password) => {
    const normalizedEmail = String(email || '').trim().toLowerCase()
    if (!normalizedEmail || !password) {
      const msg = 'Please enter both your email and password.'
      toast.error(msg)
      return { ok: false, error: msg }
    }

    try {
      const { data } = await apiClient.post('/auth/login', {
        email: normalizedEmail,
        password,
      })
      const savedUser = persistCurrentUser(data)
      if (!savedUser) {
        const msg = 'Invalid user profile returned by server.'
        toast.error(msg)
        return { ok: false, error: msg }
      }
      toast.success(`Welcome, ${savedUser.name} (${savedUser.email})!`)
      return { ok: true, user: savedUser }
    } catch (err) {
      const message =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        (err.response
          ? 'Invalid email or password.'
          : 'Unable to reach ReserveArena backend at http://localhost:8000.')
      toast.error(message)
      return { ok: false, error: message }
    }
  }

  const signup = async ({ name, email, password, phone }) => {
    const trimmedName = String(name || '').trim()
    const normalizedEmail = String(email || '').trim().toLowerCase()
    const trimmedPhone = String(phone || '').trim()

    if (!trimmedName) {
      const msg = 'Please enter your full name.'
      toast.error(msg)
      return { ok: false, error: msg }
    }
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      const msg = 'Please enter a valid email address.'
      toast.error(msg)
      return { ok: false, error: msg }
    }
    if (!trimmedPhone || trimmedPhone.replace(/\D/g, '').length < 10) {
      const msg = 'Please enter a valid 10-digit mobile phone number.'
      toast.error(msg)
      return { ok: false, error: msg }
    }
    if (!password || password.length < 6) {
      const msg = 'Password must be at least 6 characters long.'
      toast.error(msg)
      return { ok: false, error: msg }
    }

    try {
      const { data } = await apiClient.post('/auth/signup', {
        name: trimmedName,
        email: normalizedEmail,
        password,
        phone: trimmedPhone,
      })
      const savedUser = persistCurrentUser({
        id: data?.id ?? data?.userId,
        name: data?.name || trimmedName,
        email: data?.email || normalizedEmail,
        phone: data?.phone || trimmedPhone,
        role: data?.role || 'user',
        title: data?.title,
        initials: data?.initials,
      })
      if (!savedUser) {
        const msg =
          'Account created, but session data was invalid. Please sign in.'
        toast.error(msg)
        return { ok: false, error: msg }
      }
      toast.success(`Welcome, ${savedUser.name} (${savedUser.email})!`)
      return { ok: true, user: savedUser }
    } catch (err) {
      const message =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        (err.response
          ? 'Could not create account. Please check your details.'
          : 'Unable to reach ReserveArena backend at http://localhost:8000.')
      toast.error(message)
      return { ok: false, error: message }
    }
  }

  const updateUserPhone = useCallback(
    (phone) => {
      if (!currentUser) return
      const trimmed = String(phone || '').trim()
      if (!trimmed || currentUser.phone === trimmed) return
      persistCurrentUser({ ...currentUser, phone: trimmed })
    },
    [currentUser, persistCurrentUser]
  )

  const logout = useCallback(() => {
    persistCurrentUser(null)
    toast.success('Logged out safely')
    try {
      window.history.replaceState(null, '', '/')
    } catch {
      // Ignore history API errors
    }
  }, [persistCurrentUser])

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        login,
        signup,
        logout,
        updateUserPhone,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
