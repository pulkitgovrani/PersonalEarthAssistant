import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth0 } from '@auth0/auth0-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { apiJson } from '../lib/api'

type Dashboard = {
  earthScore: number
  breakdown: {
    commute: number
    home: number
    diet: number
    flights: number
    energy: number
    total: number
  }
  rubric: string
  onboarding: Record<string, string>
}

type Stats = {
  streakDays: number
  lastActiveDay: string | null
  scoreHistory: { created_at: string; total: number }[]
  badges: { id: string; title: string }[]
  weeklyGoal: {
    week_start: string
    target: string
    note: string | null
  } | null
  messageCount: number
  scoreDelta: number | null
}

function shortDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return iso
  }
}

export function DashboardPage() {
  const { getAccessTokenSilently } = useAuth0()
  const [data, setData] = useState<Dashboard | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const tokenFn = () =>
          getAccessTokenSilently({
            authorizationParams: {
              audience: import.meta.env.VITE_AUTH0_AUDIENCE,
            },
          })
        const [d, s] = await Promise.all([
          apiJson<Dashboard>('/api/dashboard', tokenFn),
          apiJson<Stats>('/api/stats', tokenFn),
        ])
        if (!cancelled) {
          setData(d)
          setStats(s)
        }
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : 'Failed to load')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [getAccessTokenSilently])

  if (error) {
    return (
      <div className="page">
        <h1 className="page-title">Dashboard</h1>
        <p className="error">{error}</p>
        <p>
          <Link to="/onboarding">Complete onboarding</Link> first.
        </p>
      </div>
    )
  }

  if (!data || !stats) {
    return (
      <p className="page-lead" style={{ padding: '2rem 0' }}>
        Loading dashboard…
      </p>
    )
  }

  const lineData = stats.scoreHistory.map((h) => ({
    label: shortDate(h.created_at),
    score: Math.round(h.total),
  }))

  const barData = [
    { name: 'Commute', pts: data.breakdown.commute },
    { name: 'Home', pts: data.breakdown.home },
    { name: 'Diet', pts: data.breakdown.diet },
    { name: 'Flights', pts: data.breakdown.flights },
    { name: 'Energy', pts: data.breakdown.energy },
  ]

  return (
    <div className="page dashboard-page">
      <header className="page-head" style={{ marginBottom: '1.5rem' }}>
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-lead">
            Private Earth Score—transparent demo rubric, not a full lifecycle assessment.
          </p>
        </div>
      </header>

      <div className="stat-grid card card-elevated">
        <div className="stat-pill">
          <span className="stat-label">Streak</span>
          <span className="stat-value">{stats.streakDays} days</span>
        </div>
        <div className="stat-pill">
          <span className="stat-label">Messages</span>
          <span className="stat-value">{stats.messageCount}</span>
        </div>
        {stats.scoreDelta != null && (
          <div className="stat-pill">
            <span className="stat-label">Last change</span>
            <span className="stat-value">
              {stats.scoreDelta > 0 ? '+' : ''}
              {stats.scoreDelta}
            </span>
          </div>
        )}
      </div>

      {stats.badges.length > 0 && (
        <div className="card badge-card">
          <h2>Badges</h2>
          <div className="badge-strip">
            {stats.badges.map((b) => (
              <span key={b.id} className="badge" title={b.id}>
                {b.title}
              </span>
            ))}
          </div>
        </div>
      )}

      {stats.weeklyGoal && (
        <div className="card weekly-goal-card">
          <h2>This week&apos;s focus</h2>
          <p className="weekly-target">{stats.weeklyGoal.target}</p>
          {stats.weeklyGoal.note && (
            <p style={{ color: 'var(--muted)', marginBottom: 0 }}>{stats.weeklyGoal.note}</p>
          )}
        </div>
      )}

      <div className="card card-elevated">
        <div className="score-big">{data.earthScore}</div>
        <p style={{ marginTop: '0.75rem', marginBottom: 0 }}>
          out of 100 — higher means greener habits in this demo model
        </p>
      </div>

      {lineData.length > 0 && (
        <div className="card chart-card">
          <h2>Score over time</h2>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={lineData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="score"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  dot={{ fill: 'var(--accent)' }}
                  animationDuration={600}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="card chart-card">
        <h2>Category points</h2>
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={barData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" tick={{ fill: 'var(--muted)', fontSize: 11 }} />
              <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                }}
              />
              <Bar dataKey="pts" fill="var(--accent)" radius={[4, 4, 0, 0]} animationDuration={600} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="breakdown breakdown-legacy">
          <div>
            <span>Commute</span>
            <span>{data.breakdown.commute}</span>
          </div>
          <div>
            <span>Home</span>
            <span>{data.breakdown.home}</span>
          </div>
          <div>
            <span>Diet</span>
            <span>{data.breakdown.diet}</span>
          </div>
          <div>
            <span>Flights</span>
            <span>{data.breakdown.flights}</span>
          </div>
          <div>
            <span>Energy</span>
            <span>{data.breakdown.energy}</span>
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Stored profile</h2>
        <pre className="rubric">{JSON.stringify(data.onboarding, null, 2)}</pre>
      </div>
      <div className="card">
        <h2>Rubric (markdown)</h2>
        <pre className="rubric">{data.rubric}</pre>
      </div>
      <p>
        <Link className="button primary" to="/chat">
          Open assistant
        </Link>
      </p>
    </div>
  )
}
