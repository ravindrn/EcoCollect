import { env } from '../config/env'
import { getToken } from './session'

export type NotificationItem = {
  id: string
  type: string
  title: string
  body: string
  data: Record<string, unknown> | null
  readAt: string | null
  createdAt: string
}

export type NotificationsResponse = {
  notifications: NotificationItem[]
  unreadCount: number
}

export async function getNotifications(unreadOnly = false): Promise<NotificationsResponse> {
  const token = await getToken()
  const qs = unreadOnly ? '?unreadOnly=1' : ''
  const response = await fetch(`${env.apiBaseUrl}/notifications${qs}`, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token ?? ''}`,
    },
  })
  const body = (await response.json()) as { data?: NotificationsResponse; error?: { message?: string } }
  if (!response.ok) throw new Error(body.error?.message ?? 'LOAD_FAILED')
  return body.data ?? { notifications: [], unreadCount: 0 }
}

export async function markNotificationRead(id: string): Promise<void> {
  const token = await getToken()
  const response = await fetch(`${env.apiBaseUrl}/notifications/${id}/read`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token ?? ''}`,
    },
  })
  if (!response.ok) throw new Error('MARK_FAILED')
}

export async function markAllNotificationsRead(): Promise<void> {
  const token = await getToken()
  const response = await fetch(`${env.apiBaseUrl}/notifications/read-all`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token ?? ''}`,
    },
  })
  if (!response.ok) throw new Error('MARK_ALL_FAILED')
}