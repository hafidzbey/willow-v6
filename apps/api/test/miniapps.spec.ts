import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { GUARDS_METADATA } from '@nestjs/common/constants'
import { AuthGuard } from '../src/auth/auth.guard'
import { AppError } from '../src/common/errors'
import { MiniAppsController } from '../src/miniapps/miniapps.controller'
import { createTenant, resetDatabase } from './fixtures'

describe('Mini Apps & Container Sandbox API', () => {
  const controller = new MiniAppsController()
  let ownerAuth = { userId: '', sessionId: 's-1', installationId: 'install-s-1' }
  let otherAuth = { userId: '', sessionId: 's-2', installationId: 'install-s-2' }

  beforeAll(async () => {
    await resetDatabase()
    const tenant = await createTenant('MiniAppTenant')
    ownerAuth = { userId: tenant.ownerId, sessionId: 's-1', installationId: 'install-s-1' }
    otherAuth = { userId: tenant.outsiderId, sessionId: 's-2', installationId: 'install-s-2' }
  })

  afterAll(async () => {
    await resetDatabase()
  })

  it('enforces AuthGuard on MiniAppsController', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, MiniAppsController) as unknown[] | undefined
    expect(guards).toContain(AuthGuard)
  })

  it('lists verified mini apps from directory', async () => {
    const apps = await controller.list()
    expect(apps.length).toBeGreaterThan(0)
    expect(apps.some((a) => a.id === 'app-absensi')).toBe(true)
    expect(apps.some((a) => a.id === 'app-katering')).toBe(true)
  })

  it('filters mini apps by category', async () => {
    const workApps = await controller.list('WORK')
    expect(workApps.every((a) => a.category === 'WORK')).toBe(true)
    expect(workApps.some((a) => a.id === 'app-absensi')).toBe(true)
  })

  it('returns detailed metadata and permissions for a specific verified mini app', async () => {
    const details = await controller.getDetails('app-absensi')
    expect(details.id).toBe('app-absensi')
    expect(details.name).toBe('Absensi & Cuti Tim')
    expect(details.permissions).toContain('location')
  })

  it('refuses unknown or empty mini app IDs with 404 in getDetails', async () => {
    for (const badId of ['unknown-app', '../evil', '']) {
      let thrown: unknown
      try {
        await controller.getDetails(badId)
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(AppError)
      expect((thrown as AppError).getStatus()).toBe(404)
      expect((thrown as AppError).code).toBe('NOT_FOUND')
    }
  })

  it('generates isolated launch session token bound strictly to caller auth.userId', async () => {
    const launchA = await controller.createLaunchToken(ownerAuth, 'app-absensi')
    const launchB = await controller.createLaunchToken(otherAuth, 'app-absensi')

    expect(launchA.miniAppId).toBe('app-absensi')
    expect(launchA.launchSessionId).toBeDefined()
    expect(launchA.authToken).toBe(`mat_${launchA.launchSessionId}_app-absensi_${ownerAuth.userId}`)
    expect(launchA.expiresAt).toBeDefined()

    expect(launchB.authToken).toBe(`mat_${launchB.launchSessionId}_app-absensi_${otherAuth.userId}`)
    expect(launchB.authToken).not.toContain(ownerAuth.userId)
  })

  it('refuses launch token minting for unknown mini app IDs with 404 and unauthenticated callers with 401', async () => {
    let notFoundErr: unknown
    try {
      await controller.createLaunchToken(ownerAuth, 'unverified-app')
    } catch (error) {
      notFoundErr = error
    }
    expect(notFoundErr).toBeInstanceOf(AppError)
    expect((notFoundErr as AppError).getStatus()).toBe(404)

    await expect(
      controller.createLaunchToken({ userId: '', sessionId: '', installationId: '' }, 'app-absensi'),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  })
})
