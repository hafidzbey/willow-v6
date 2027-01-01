/**
 * English — the primary product language (Brand §37: the international line is never replaced).
 * Voice (Brand §14): short before long, human before technical, outcome before feature,
 * confident without exaggeration.
 */
export const en = {
  common: {
    continue: 'Continue',
    send: 'Send',
    create: 'Create',
    join: 'Join',
    cancel: 'Cancel',
    retry: 'Try again',
    delete: 'Delete',
  },
  auth: {
    phoneTitle: 'What’s your number?',
    phoneSubtitle: 'We’ll text you a code to confirm it’s you.',
    codeTitle: 'Enter your code',
    codeSubtitle: 'Sent to {phone}',
    resend: 'Send a new code',
    resendIn: 'You can request a new code in {seconds}s',
    invalidPhone: 'That number doesn’t look right. Check the country code and try again.',
    invalidCode: 'That code didn’t match. {attempts} attempts left.',
    expiredCode: 'That code has expired. Request a new one.',
    tooManyAttempts: 'Too many attempts. Request a new code to continue.',
    rateLimited: 'You’ve requested several codes. Try again in {minutes} minutes.',
  },
  profile: {
    nameTitle: 'What should people call you?',
    namePlaceholder: 'Your name',
    photoAdd: 'Add a photo',
    bioPlaceholder: 'Say what matters.',
  },
  contacts: {
    permissionTitle: 'Find people you already know',
    permissionBody:
      'Willow checks which of your contacts are here. Your address book stays on your phone.',
    allow: 'Allow contacts',
    skip: 'Not now',
    empty: 'No contacts here yet. Invite someone to get started.',
    onWillow: 'On Willow',
    invite: 'Invite',
  },
  chats: {
    empty: 'Say what matters.',
    emptySubtitle: 'Start a conversation and Willow keeps up with it.',
    typing: 'typing…',
    typingMany: '{count} people are typing…',
    you: 'You',
  },
  ai: {
    catchUp: 'Catch Up',
    askWillow: 'Ask Willow',
    thinking: 'Reading the conversation…',
    catchUpEmpty: 'Nothing new since you last looked.',
    noAnswer: 'I couldn’t find that in this conversation.',
    sources: 'Sources',
    viewSource: 'Go to message',
    decisions: 'Decisions',
    actions: 'Actions',
    deadlines: 'Deadlines',
    confirmReminder: 'Create this reminder?',
    confirmTask: 'Create this task?',
    intro:
      'I’m Willow. I read this conversation so you don’t have to scroll it. Ask me anything about it — I only see what you can see.',
  },
  work: {
    title: 'Work',
    tasksEmpty: 'No open actions. Willow will pick them up as they come.',
    assignedToYou: 'Assigned to you',
    dueToday: 'Due today',
    overdue: 'Overdue',
  },
  errors: {
    offline: 'You’re offline. Messages will send when you reconnect.',
    sendFailed: 'That message didn’t send. Tap to try again.',
    generic: 'Something went wrong on our side. Try again in a moment.',
    notFound: 'That’s not here anymore.',
    forbidden: 'You don’t have access to this.',
  },
} as const

/**
 * The shape of a locale catalogue, with literal values widened to `string`.
 *
 * `en` is `as const` so its keys are exact, but a translation must match the *structure*, not
 * the English words. Widening here is what makes `id.ts` type-check while still failing to
 * compile if a key is missing, misspelled or extra.
 */
type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> }

export type Messages = Widen<typeof en>
