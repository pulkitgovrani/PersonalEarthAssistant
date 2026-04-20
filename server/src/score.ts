import type { Onboarding } from './onboarding.js'

export type ScoreBreakdown = {
  commute: number
  home: number
  diet: number
  flights: number
  energy: number
  total: number
}

/** Higher = greener lifestyle (0–100). */
export function computeEarthScore(o: Onboarding): ScoreBreakdown {
  const commute =
    o.commute === 'bike_walk'
      ? 22
      : o.commute === 'transit'
        ? 18
        : o.commute === 'mixed'
          ? 12
          : 6

  const home =
    o.homeSize === 'studio_small'
      ? 18
      : o.homeSize === 'medium'
        ? 14
        : 8

  const diet =
    o.diet === 'vegan'
      ? 22
      : o.diet === 'veg'
        ? 18
        : o.diet === 'flex'
          ? 12
          : 6

  const flights =
    o.flightsPerYear === '0'
      ? 18
      : o.flightsPerYear === '1_2'
        ? 12
        : 4

  const energy =
    o.energyAwareness === 'high'
      ? 20
      : o.energyAwareness === 'medium'
        ? 14
        : 8

  const total = Math.min(
    100,
    Math.round(commute + home + diet + flights + energy),
  )
  return { commute, home, diet, flights, energy, total }
}

export function scoreRubricMarkdown(): string {
  return [
    '### Private Earth Score rubric (transparent)',
    '- Commute: bike/walk up to 22, transit 18, mixed 12, car-heavy 6.',
    '- Home size: smaller footprint scores higher (studio/small 18 → large 8).',
    '- Diet: vegan 22 → meat daily 6 (coarse proxy, not moral judgment).',
    '- Flights: none 18 → 3+ long trips 4.',
    '- Energy habits: high awareness 20 → low 8.',
    '',
    'Total is capped at 100. This is a demo estimator, not a lifecycle assessment.',
  ].join('\n')
}
