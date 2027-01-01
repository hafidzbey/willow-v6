export type RoomKind = 'Personal' | 'Group' | 'Private Room' | 'Workspace' | 'Willow'
export type TaskStage = 'Rencana' | 'Berjalan' | 'Review' | 'Selesai'
export type TaskPriority = 'Tinggi' | 'Biasa' | 'Rendah'
export type TodoFilter = 'mine' | 'sent' | 'waiting' | 'approve' | 'done'
export type Screen =
  | 'loading'
  | 'auth'
  | 'chats'
  | 'chat'
  | 'explore'
  | 'work'
  | 'ai'
  | 'calls'
  | 'me'
  | 'board'
  | 'todo'
  | 'assistant'

export interface Reaction {
  by: string
  emoji: string
}

export interface TaskStep {
  text: string
  done: boolean
}

export interface WaitingState {
  reason: string
  at: number
  follow: string
  sent?: boolean
}

export interface Meeting {
  id: string
  title: string
  by: string
  start: number
  end: number
  people: string[]
  notes?: string
  cancelled?: boolean
}

export interface OfficeFile {
  key: string
  kind: 'docx' | 'xlsx' | 'pptx'
  title: string
  rows: string[][]
  version: number
  editor: string
  mid?: string
  time: number
}

export interface DailyPrefs {
  enabled: boolean
  escalate: boolean
  start: string
  end: string
}

export interface ChatMessage {
  id: string
  key?: string
  by: string
  text: string
  time: number
  reply?: string
  eligible?: boolean
  pinned?: boolean
  tag?: 'Tugas' | 'Keputusan' | ''
  owner?: string
  creator?: string
  reviewer?: string | null
  reviewToken?: string | null
  stage?: TaskStage | ''
  due?: string
  clock?: string
  lead?: number
  priority?: TaskPriority
  done?: boolean
  acceptedAt?: number | null
  assignedBy?: string | null
  assignedAt?: number | null
  assignment?: string
  required?: boolean
  proof?: string
  waiting?: WaitingState | null
  repeat?: '' | 'daily' | 'weekly' | 'monthly'
  steps?: TaskStep[]
  reactions?: Reaction[]
  needs?: string[]
  origin?: string
  source?: string | null
  sourceRoom?: string
  sourceTask?: string
  media?: {
    size: number
    name: string
    url?: string
    mimeType?: string
    isImage?: boolean
  }
}

export interface ActiveSessionInfo {
  id: string
  deviceId: string
  platform: string
  model?: string | null
  appVersion?: string | null
  lastActiveAt: string
  createdAt: string
  isCurrent: boolean
}

export interface ChatRoom {
  id: string
  name: string
  kind: RoomKind
  users: string[]
  yes: string[]
  seen: Record<string, number>
  messages: ChatMessage[]
  typingUsers?: string[]
  files?: OfficeFile[]
  events?: Meeting[]
  limit?: number
  personalPlan?: boolean
  daily?: DailyPrefs
  cloud?: string[]
  cloudModel?: string
  cloudEpoch?: string | null
}

export interface AssistantResult {
  answer: string
  count: number
  items: ChatMessage[]
}

export interface TaskProposal {
  id: string
  by: string
  text: string
  time: number
  owner: string
  due: string
  tag: string
  stage: string
  done: boolean
}

export interface ModalState {
  type: 'message' | 'newChat' | 'newTask' | 'daily'
  roomId?: string
  message?: ChatMessage
}
