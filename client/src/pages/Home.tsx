import { Link, useSearchParams } from 'react-router-dom'
import { useAuth0 } from '@auth0/auth0-react'

export function Home() {
  const { isAuthenticated, loginWithRedirect } = useAuth0()
  const [searchParams, setSearchParams] = useSearchParams()
  const oauthError = searchParams.get('error')
  const oauthDesc = searchParams.get('error_description')

  return (
    <div className="page">
      {oauthError && (
        <div className="card oauth-error-card">
          <h2 style={{ marginTop: 0 }}>Sign-in error</h2>
          <p style={{ marginBottom: '0.5rem' }}>
            <code>{oauthError}</code>
            {oauthDesc && (
              <>
                {' '}
                — {decodeURIComponent(oauthDesc.replace(/\+/g, ' '))}
              </>
            )}
          </p>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setSearchParams({}, { replace: true })
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      <section className="hero">
        <span className="hero-badge">Private · Server-side AI</span>
        <h1 className="hero-title">Lower-impact choices, one chat at a time.</h1>
        <p className="hero-lead">
          Sign in, set a quick lifestyle profile, then get tailored nudges—API keys and models stay
          on the server, not in your browser.
        </p>
        {isAuthenticated ? (
          <Link className="button primary" to="/onboarding">
            Continue to onboarding
          </Link>
        ) : (
          <button type="button" className="primary" onClick={() => loginWithRedirect()}>
            Log in to start
          </button>
        )}
      </section>

      <div className="feature-grid">
        <div className="feature-tile">
          <h3>Secure access</h3>
          <p>Auth0 login and JWT-backed API—your data is keyed to your account.</p>
        </div>
        <div className="feature-tile">
          <h3>Earth score</h3>
          <p>A transparent rubric turns onboarding into a simple 0–100 snapshot.</p>
        </div>
        <div className="feature-tile">
          <h3>Smart chat</h3>
          <p>Assistant can update your saved habits via server-side tools—no secrets in the client.</p>
        </div>
        <div className="feature-tile">
          <h3>Streaks & badges</h3>
          <p>Activity and score history fuel streaks and lightweight achievements on the dashboard.</p>
        </div>
      </div>
    </div>
  )
}
