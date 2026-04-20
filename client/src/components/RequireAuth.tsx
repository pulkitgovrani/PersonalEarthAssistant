import { useAuth0 } from '@auth0/auth0-react'
import { useLocation } from 'react-router-dom'
import { useEffect } from 'react'

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, loginWithRedirect } = useAuth0()
  const location = useLocation()

  useEffect(() => {
    if (isLoading || isAuthenticated) return
    void loginWithRedirect({
      appState: { returnTo: location.pathname + location.search },
    })
  }, [isLoading, isAuthenticated, loginWithRedirect, location])

  if (isLoading) {
    return <p style={{ color: 'var(--muted)' }}>Checking session…</p>
  }
  if (!isAuthenticated) {
    return <p style={{ color: 'var(--muted)' }}>Redirecting to sign in…</p>
  }
  return children
}
