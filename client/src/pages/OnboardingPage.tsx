import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth0 } from '@auth0/auth0-react'
import { apiJson } from '../lib/api'

const defaultForm = {
  commute: 'mixed' as const,
  homeSize: 'medium' as const,
  diet: 'flex' as const,
  flightsPerYear: '1_2' as const,
  energyAwareness: 'medium' as const,
}

export function OnboardingPage() {
  const { getAccessTokenSilently } = useAuth0()
  const navigate = useNavigate()
  const [form, setForm] = useState(defaultForm)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await apiJson<{ earthScore: number }>(
        '/api/profile/onboarding',
        () =>
          getAccessTokenSilently({
            authorizationParams: {
              audience: import.meta.env.VITE_AUTH0_AUDIENCE,
            },
          }),
        { method: 'PUT', body: JSON.stringify(form) },
      )
      navigate('/dashboard')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <header className="page-head" style={{ marginBottom: '1.25rem' }}>
        <div>
          <h1 className="page-title">Onboarding</h1>
          <p className="page-lead">Coarse inputs for a demo score—you can refine details in chat.</p>
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      <form className="card card-elevated" onSubmit={onSubmit}>
        <label htmlFor="commute">Main commute style</label>
        <select
          id="commute"
          value={form.commute}
          onChange={(e) =>
            setForm((f) => ({
              ...f,
              commute: e.target.value as typeof form.commute,
            }))
          }
        >
          <option value="bike_walk">Mostly bike or walk</option>
          <option value="transit">Mostly transit</option>
          <option value="mixed">Mixed</option>
          <option value="car">Mostly car</option>
        </select>

        <label htmlFor="homeSize">Home size (rough proxy for footprint)</label>
        <select
          id="homeSize"
          value={form.homeSize}
          onChange={(e) =>
            setForm((f) => ({
              ...f,
              homeSize: e.target.value as typeof form.homeSize,
            }))
          }
        >
          <option value="studio_small">Studio / small</option>
          <option value="medium">Medium</option>
          <option value="large">Large</option>
        </select>

        <label htmlFor="diet">Diet pattern</label>
        <select
          id="diet"
          value={form.diet}
          onChange={(e) =>
            setForm((f) => ({ ...f, diet: e.target.value as typeof form.diet }))
          }
        >
          <option value="vegan">Vegan</option>
          <option value="veg">Vegetarian</option>
          <option value="flex">Flexitarian</option>
          <option value="meat_daily">Meat most days</option>
        </select>

        <label htmlFor="flights">Long flights per year (rough)</label>
        <select
          id="flights"
          value={form.flightsPerYear}
          onChange={(e) =>
            setForm((f) => ({
              ...f,
              flightsPerYear: e.target.value as typeof form.flightsPerYear,
            }))
          }
        >
          <option value="0">None</option>
          <option value="1_2">1–2</option>
          <option value="3_plus">3+</option>
        </select>

        <label htmlFor="energy">Energy habits awareness</label>
        <select
          id="energy"
          value={form.energyAwareness}
          onChange={(e) =>
            setForm((f) => ({
              ...f,
              energyAwareness: e.target
                .value as typeof form.energyAwareness,
            }))
          }
        >
          <option value="high">High (track usage, efficient appliances)</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <button type="submit" className="primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save & see dashboard'}
        </button>
      </form>
    </div>
  )
}
