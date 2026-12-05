import { Component } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { USER_STORAGE_KEY } from '../../api/client'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected interface error occurred.',
    }
  }

  componentDidCatch(error, errorInfo) {
    console.error('ReserveArena UI ErrorBoundary caught:', error, errorInfo)
  }

  handleResetAndReturnToLogin = () => {
    try {
      localStorage.removeItem(USER_STORAGE_KEY)
      localStorage.removeItem('token')
      window.history.replaceState(null, '', '/')
    } catch {
      // Ignore storage/history cleanup failures
    }
    this.setState({ hasError: false, errorMessage: '' })
    window.location.assign('/')
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#101820] text-white flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-[#27493B] bg-[#172F25] p-8 shadow-sm text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/15 text-[#A3FF12]">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl font-semibold text-white mt-4">
              Something went wrong
            </h1>
            <p className="text-sm text-[#A7B0AA] mt-2 leading-relaxed">
              ReserveArena encountered a temporary screen error while switching views. Resetting your
              local session will return you safely to the login page.
            </p>
            {this.state.errorMessage && (
              <p className="mt-3 rounded-lg border border-[#27493B] bg-[#101820] px-3 py-2 font-mono text-xs text-[#A7B0AA] break-words">
                {this.state.errorMessage}
              </p>
            )}
            <button
              type="button"
              onClick={this.handleResetAndReturnToLogin}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#22C55E] px-4 py-3 text-sm font-semibold text-[#101820] hover:bg-[#16A34A] transition-colors shadow-xs cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reset &amp; Return to Login</span>
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
