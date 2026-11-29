import { env } from '../config/env'
import { getToken } from './session'

export type StopVisitsResponse = {
  visitedStopIds: string[]
  visits: { stopId: string; visitedAt: string }[]
}

export async function getMyVisits(): Promise<StopVisitsResponse> {
  const token = await getToken()
  const response = await fetch(`${env.apiBaseUrl}/routes/me/visits`, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token ?? ''}`,
    },
  })
  const body = (await response.json()) as { data?: StopVisitsResponse; error?: { message?: string } }
  if (!response.ok) throw new Error(body.error?.message ?? 'LOAD_FAILED')
  return body.data ?? { visitedStopIds: [], visits: [] }
}

export async function markStopArrived(stopId: string): Promise<void> {
  const token = await getToken()
  const response = await fetch(`${env.apiBaseUrl}/routes/me/stops/${stopId}/arrive`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token ?? ''}`,
    },
  })
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
    console.error('[markStopArrived] error body:', body)
    throw new Error(body?.error?.message ?? 'ARRIVE_FAILED')
  }
}

/**
 * Reverses a previously recorded arrival.
 * Requires the backend to expose:
 *   DELETE /routes/me/stops/:stopId/arrive
 * which should remove the visit row for the current driver + stop.
 */
export async function unmarkStopArrived(stopId: string): Promise<void> {
  const token = await getToken()
  const response = await fetch(`${env.apiBaseUrl}/routes/me/stops/${stopId}/arrive`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token ?? ''}`,
    },
  })
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
    console.error('[unmarkStopArrived] error body:', body)
    throw new Error(body?.error?.message ?? 'UNARRIVE_FAILED')
  }
}