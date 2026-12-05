import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'react-hot-toast'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/common/ErrorBoundary.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 4000,
          style: {
            background: '#172F25',
            color: '#FFFFFF',
            border: '1px solid #22C55E',
            borderRadius: '12px',
            fontSize: '13px',
            fontWeight: 500,
            boxShadow: '0 10px 25px -5px rgba(16, 24, 32, 0.55)',
          },
          success: {
            iconTheme: {
              primary: '#22C55E',
              secondary: '#101820',
            },
          },
          error: {
            iconTheme: {
              primary: '#FB7185',
              secondary: '#101820',
            },
          },
        }}
      />
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
