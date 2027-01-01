import { HttpException, HttpStatus } from '@nestjs/common'

/**
 * Application errors (§69: "clear errors").
 *
 * Every error carries a stable machine-readable `code` alongside a human sentence, so clients
 * can branch on the code and still have something to show when they don't recognise it.
 * Messages explain what happened and what to do — never an apology, never a stack trace.
 */
export class AppError extends HttpException {
  constructor(
    readonly code: string,
    message: string,
    status: HttpStatus,
    readonly details?: Record<string, unknown>,
  ) {
    super({ error: code, message, ...(details ?? {}) }, status)
  }
}

export const Errors = {
  /**
   * Carries the normaliser's own reason. `reason` is a stable machine code the client can branch
   * on; `message` is the Indonesian sentence a person reads.
   */
  invalidPhone: (reason = 'INVALID', message = 'Nomor itu sepertinya keliru. Periksa kode negara lalu coba lagi.') =>
    new AppError('INVALID_PHONE', message, HttpStatus.BAD_REQUEST, { reason }),

  otpNotFound: () =>
    new AppError(
      'OTP_NOT_FOUND',
      'That code has expired. Request a new one.',
      HttpStatus.BAD_REQUEST,
    ),

  otpExpired: () =>
    new AppError(
      'OTP_EXPIRED',
      'That code has expired. Request a new one.',
      HttpStatus.BAD_REQUEST,
    ),

  otpIncorrect: (attemptsLeft: number) =>
    new AppError(
      'OTP_INCORRECT',
      `That code didn’t match. ${attemptsLeft} attempts left.`,
      HttpStatus.BAD_REQUEST,
      { attemptsLeft },
    ),

  otpTooManyAttempts: () =>
    new AppError(
      'OTP_TOO_MANY_ATTEMPTS',
      'Too many attempts. Request a new code to continue.',
      HttpStatus.TOO_MANY_REQUESTS,
    ),

  /**
   * The provider accepted the request and could not deliver it.
   *
   * 503, not 500. The distinction is not cosmetic: a 500 tells a client the server has a defect and
   * is worth retrying blindly, while this says a dependency is unavailable right now and is worth
   * retrying shortly. Before this existed, a rejected SMS produced `Internal server error` — the
   * one outcome a person can do nothing with, and the one that hides a misconfigured provider
   * behind a symptom that looks like a crash.
   */
  otpDeliveryFailed: () =>
    new AppError(
      'OTP_DELIVERY_FAILED',
      'Kami belum bisa mengirim kodenya sekarang. Coba lagi sebentar lagi.',
      HttpStatus.SERVICE_UNAVAILABLE,
    ),

  /**
   * Rounded up to whole minutes, because a person reading this needs an order of magnitude and
   * not a second count. The plural is not decoration: the per-minute limits make "in 1 minutes"
   * the ordinary case rather than the rare one.
   */
  rateLimited: (retryAfterSeconds: number) => {
    const minutes = Math.ceil(retryAfterSeconds / 60)
    return new AppError(
      'RATE_LIMITED',
      `You’ve made several requests. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      HttpStatus.TOO_MANY_REQUESTS,
      { retryAfterSeconds },
    )
  },

  invalidRefreshToken: () =>
    new AppError(
      'INVALID_REFRESH_TOKEN',
      'Your session has ended. Sign in again.',
      HttpStatus.UNAUTHORIZED,
    ),

  unauthenticated: () =>
    new AppError('UNAUTHENTICATED', 'Sign in to continue.', HttpStatus.UNAUTHORIZED),

  forbidden: () =>
    new AppError('FORBIDDEN', 'You don’t have access to this.', HttpStatus.FORBIDDEN),

  notFound: (what = 'That') =>
    new AppError('NOT_FOUND', `${what} isn’t here anymore.`, HttpStatus.NOT_FOUND),

  consentRequired: () =>
    new AppError(
      'CONSENT_REQUIRED',
      'Allow contact discovery to find people you already know.',
      HttpStatus.FORBIDDEN,
    ),

  reportTargetRequired: () =>
    new AppError(
      'REPORT_TARGET_REQUIRED',
      'Sebutkan percakapan atau akun yang ingin dilaporkan.',
      HttpStatus.BAD_REQUEST,
    ),

  emptyMessage: () =>
    new AppError('EMPTY_MESSAGE', 'Pesan tidak boleh kosong.', HttpStatus.BAD_REQUEST),

  /**
   * A block row against yourself means nothing: it hides nobody, and the pair would then read as
   * "these two have a block between them" everywhere a block is checked.
   */
  cannotBlockYourself: () =>
    new AppError(
      'CANNOT_BLOCK_YOURSELF',
      'Tidak bisa memblokir diri sendiri.',
      HttpStatus.BAD_REQUEST,
    ),

  /**
   * The actor can see the resource but this action is not available on it. Distinct from
   * not-found, which is reserved for resources whose existence must stay secret.
   */
  actionNotAvailable: (action: string) =>
    new AppError(
      'ACTION_NOT_AVAILABLE',
      'Tindakan ini tidak tersedia di sini.',
      HttpStatus.FORBIDDEN,
      { action },
    ),

  exclusionLocked: () =>
    new AppError(
      'EXCLUSION_LOCKED',
      'Pengecualian ini dibuat oleh administrator dan hanya administrator yang dapat mencabutnya.',
      HttpStatus.FORBIDDEN,
    ),

  providerFlagIsPlatformScoped: () =>
    new AppError(
      'PROVIDER_FLAG_PLATFORM_ONLY',
      'Menonaktifkan penyedia AI adalah keputusan platform, bukan organisasi.',
      HttpStatus.FORBIDDEN,
    ),

  aiNotAvailable: (message: string) =>
    new AppError('AI_NOT_AVAILABLE', message, HttpStatus.CONFLICT),

  aiConsentRequired: () =>
    new AppError(
      'AI_CONSENT_REQUIRED',
      'Setujui pemrosesan AI untuk workspace ini terlebih dahulu.',
      HttpStatus.FORBIDDEN,
    ),

  slugTaken: () =>
    new AppError('SLUG_TAKEN', 'Nama pendek itu sudah dipakai. Coba yang lain.', HttpStatus.CONFLICT),

  invitationExpired: () =>
    new AppError('INVITATION_EXPIRED', 'Undangan ini sudah kedaluwarsa.', HttpStatus.GONE),

  invitationExhausted: () =>
    new AppError('INVITATION_EXHAUSTED', 'Undangan ini sudah mencapai batas pemakaian.', HttpStatus.GONE),

  lastOwner: () =>
    new AppError(
      'LAST_OWNER',
      'Pemilik terakhir tidak dapat dikeluarkan. Alihkan kepemilikan lebih dahulu.',
      HttpStatus.CONFLICT,
    ),

  notAnOrganizationMember: () =>
    new AppError(
      'NOT_AN_ORGANIZATION_MEMBER',
      'Orang ini belum menjadi anggota organisasi. Undang ke organisasi terlebih dahulu.',
      HttpStatus.CONFLICT,
    ),

  badPersonalConversation: () =>
    new AppError(
      'BAD_PERSONAL_CONVERSATION',
      'Obrolan pribadi harus dengan tepat satu orang lain.',
      HttpStatus.BAD_REQUEST,
    ),

  /**
   * A route that must be told which tenant it is about was not told (issue #48).
   *
   * `GET /v1/workspaces` and `GET /v1/ai/emergency-flags` publish `organizationId` as a required
   * query parameter and read it without validating it. A missing value is refused here rather than
   * carried on, because the alternative was silent: an `undefined` organization passed the
   * authorization check, whose membership lookup then asked "is this actor a member of *some*
   * organization", and Prisma dropped the field from the query, so the caller received every
   * tenant's rows. This is the 400 the published contract already promises.
   */
  organizationRequired: () =>
    new AppError(
      'ORGANIZATION_REQUIRED',
      'Sebutkan organisasi yang dimaksud.',
      HttpStatus.BAD_REQUEST,
    ),

  badOrganizationConversation: () =>
    new AppError(
      'BAD_ORGANIZATION_CONVERSATION',
      'Percakapan organisasi harus berada di dalam sebuah workspace.',
      HttpStatus.BAD_REQUEST,
    ),

  notAWorkspaceMember: () =>
    new AppError(
      'NOT_A_WORKSPACE_MEMBER',
      'Sebagian orang yang ditambahkan belum menjadi anggota workspace ini.',
      HttpStatus.CONFLICT,
    ),

  usernameTaken: () =>
    new AppError(
      'USERNAME_TAKEN',
      'That username is already in use. Try another.',
      HttpStatus.CONFLICT,
    ),

  /**
   * A group owner cannot simply walk out of a group that still has members in it.
   *
   * Distinct from `lastOwner`, which is about the organization: the situation is the same shape but
   * the remedy is different, and a client branching on the code has to know which one to offer.
   * Here the fix is to promote someone else, and the message says so.
   */
  ownerMustTransfer: () =>
    new AppError(
      'OWNER_MUST_TRANSFER',
      'Alihkan kepemilikan grup ke orang lain sebelum keluar.',
      HttpStatus.CONFLICT,
    ),

  alreadyAGroupMember: () =>
    new AppError(
      'ALREADY_A_GROUP_MEMBER',
      'Orang itu sudah ada di grup ini.',
      HttpStatus.CONFLICT,
    ),

  /** Named so a client can say which of several added people was already in the group. */
  groupMemberIsOwner: () =>
    new AppError(
      'GROUP_MEMBER_IS_OWNER',
      'Pemilik grup tidak dapat dikeluarkan. Alihkan kepemilikan lebih dahulu.',
      HttpStatus.CONFLICT,
    ),

  groupIsFull: (max: number) =>
    new AppError(
      'GROUP_IS_FULL',
      `Grup ini sudah mencapai batas ${max} anggota.`,
      HttpStatus.CONFLICT,
      { maxMembers: max },
    ),
} as const
