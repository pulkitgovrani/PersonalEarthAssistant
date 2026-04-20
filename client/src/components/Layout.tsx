import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth0 } from '@auth0/auth0-react'

export function Layout() {
  const { isAuthenticated, loginWithRedirect, logout, user } = useAuth0()

  return (
    <div className="layout-root">
      <header className="layout-header">
        <Link className="brand" to="/">
          <span className="brand-mark" aria-hidden />
          <span className="brand-text">Earth Assistant</span>
        </Link>
        <nav className="nav" aria-label="Main">
          {isAuthenticated ? (
            <>
              <NavLink className="nav-link" to="/onboarding">
                Onboarding
              </NavLink>
              <NavLink className="nav-link" to="/dashboard">
                Dashboard
              </NavLink>
              <NavLink className="nav-link" to="/chat">
                Chat
              </NavLink>
              <span className="nav-user">{user?.email ?? user?.sub}</span>
              <button
                type="button"
                className="btn-ghost"
                onClick={() =>
                  logout({ logoutParams: { returnTo: window.location.origin } })
                }
              >
                Log out
              </button>
            </>
          ) : (
            <button type="button" className="primary" onClick={() => loginWithRedirect()}>
              Log in
            </button>
          )}
        </nav>
      </header>
      <main className="layout-main">
        <Outlet />
      </main>
    </div>
  )
}
