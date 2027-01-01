import { willowApiCall, WillowApiError } from './willowApiAdapter'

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
  _actor?: string | null
): Promise<T> {
  try {
    return await willowApiCall<T>(op, data)
  } catch (err: unknown) {
    const status = err instanceof WillowApiError ? err.status : undefined
    if (status === 401 && op !== 'me' && op !== 'logout') {
      if (unauthorizedHandler) unauthorizedHandler()
      throw new UnauthorizedError()
    }
    throw err
  }
}
