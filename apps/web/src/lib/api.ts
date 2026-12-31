import { matrixApiCall } from './matrixAdapter'

export class UnauthorizedError extends Error {
  constructor(message = 'Sesi berakhir, silakan masuk kembali') {
    super(message)
    this.name = 'UnauthorizedError'
  }
}

let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

export async function apiCall<T = unknown>(
  op: string,
  data: Record<string, unknown> = {},
  actor?: string | null
): Promise<T> {
  try {
    return await matrixApiCall<T>(op, data, actor)
  } catch (err: any) {
    if (err?.status === 401 && op !== 'me' && op !== 'login' && op !== 'register') {
      if (unauthorizedHandler) unauthorizedHandler()
      throw new UnauthorizedError()
    }
    throw err
  }
}
