import type { ChatMessage, ChatRoom, TaskStage } from '../types'

export const STAGES: TaskStage[] = ['Rencana', 'Berjalan', 'Review', 'Selesai']

export const EMOJI_CHOICES = ['👍', '❤️', '✅', '😂'] as const

export const ASSISTANT_HINTS = [
  'Apa keputusan terakhir?',
  'Tugas saya',
  'Belum selesai',
  'Terlambat',
] as const

export function todayWita(nowMillis: number = Date.now()): string {
  return new Date(nowMillis + 28800000).toISOString().slice(0, 10)
}

export function roomName(room: ChatRoom | null | undefined, me: string): string {
  if (!room) return ''
  if (room.name && room.name.trim()) return room.name
  return room.users.find((u) => u !== me) || me
}

export function unreadCount(room: ChatRoom, me: string): number {
  return Math.max(0, room.messages.length - (room.seen?.[me] || 0))
}

export const roomUnread = unreadCount

export function formatChatTime(ts: number): string {
  try {
    const d = new Date(ts)
    const now = new Date()
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    }
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
  } catch {
    return ''
  }
}

export function allConsented(room: ChatRoom | null | undefined): boolean {
  if (!room || room.kind !== 'Workspace') return false
  return room.users.length > 0 && room.users.every((u) => room.yes.includes(u))
}

export function isBlocked(task: ChatMessage, allMessages: ChatMessage[]): boolean {
  if (!task.needs || task.needs.length === 0) return false
  return task.needs.some(
    (depId) => !allMessages.some((m) => m.id === depId && m.tag === 'Tugas' && m.done)
  )
}

export function getNextStage(task: ChatMessage): TaskStage {
  const stage: TaskStage = (task.stage || (task.done ? 'Selesai' : 'Rencana')) as TaskStage
  if (stage === 'Rencana') return 'Berjalan'
  if (stage === 'Berjalan') return task.reviewer ? 'Review' : 'Selesai'
  if (stage === 'Review') return 'Selesai'
  return 'Berjalan'
}

export function formatShortDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('id-ID', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  } catch {
    return ''
  }
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}
