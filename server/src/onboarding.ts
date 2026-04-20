import { z } from 'zod'

export const onboardingSchema = z.object({
  commute: z.enum(['car', 'transit', 'bike_walk', 'mixed']),
  homeSize: z.enum(['studio_small', 'medium', 'large']),
  diet: z.enum(['meat_daily', 'flex', 'veg', 'vegan']),
  flightsPerYear: z.enum(['0', '1_2', '3_plus']),
  energyAwareness: z.enum(['low', 'medium', 'high']),
})

export type Onboarding = z.infer<typeof onboardingSchema>

const partialOnboardingSchema = onboardingSchema.partial()

export function parseOnboarding(json: string | null): Onboarding | null {
  if (!json) return null
  try {
    const v = JSON.parse(json)
    return onboardingSchema.parse(v)
  } catch {
    return null
  }
}

export function mergeOnboarding(
  current: Onboarding | null,
  patch: Record<string, unknown>,
): Onboarding {
  const base = current ?? {
    commute: 'mixed',
    homeSize: 'medium',
    diet: 'flex',
    flightsPerYear: '1_2',
    energyAwareness: 'medium',
  }
  const merged = { ...base, ...patch }
  return onboardingSchema.parse(merged)
}

export function parsePartialOnboarding(
  patch: unknown,
): Partial<Onboarding> {
  return partialOnboardingSchema.parse(patch)
}
