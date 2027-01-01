import {
  Controller,
  Get,
  Post,
  UseGuards,
  HttpCode,
  Query,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common'
import type { Request } from 'express'
import { randomUUID } from 'node:crypto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { Errors } from '../common/errors'

const RawIdParam = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<Request>()
  const id = req.params?.id
  return typeof id === 'string' ? id : ''
})

export interface MiniAppMetadata {
  id: string
  name: string
  icon: string
  developer: string
  category: 'WORK' | 'COMMERCE' | 'UTILITIES' | 'LIFESTYLE'
  description: string
  version: string
  entryUrl: string
  permissions: string[]
}

@Controller('miniapps')
@UseGuards(AuthGuard)
export class MiniAppsController {
  private readonly catalog: MiniAppMetadata[] = [
    {
      id: 'app-absensi',
      name: 'Absensi & Cuti Tim',
      icon: 'access_time',
      developer: 'Willow Systems',
      category: 'WORK',
      description: 'Pencatatan kehadiran kantor dan pengajuan cuti instan.',
      version: '1.2.0',
      entryUrl: 'https://miniapp.willow.app/absensi',
      permissions: ['location', 'user.profile'],
    },
    {
      id: 'app-katering',
      name: 'Katering Kantor & Makan Siang',
      icon: 'restaurant',
      developer: 'Kantin Berkah',
      category: 'COMMERCE',
      description: 'Pesan menu makan siang dan bayar patungan bersama tim.',
      version: '2.0.1',
      entryUrl: 'https://miniapp.willow.app/katering',
      permissions: ['payments', 'user.profile'],
    },
    {
      id: 'app-tiket',
      name: 'Reservasi Ruang Rapat & Tiket',
      icon: 'meeting_room',
      developer: 'Facility Operations',
      category: 'WORK',
      description: 'Booking proyektor dan ruang meeting kantor secara realtime.',
      version: '1.0.4',
      entryUrl: 'https://miniapp.willow.app/room-booking',
      permissions: ['user.profile'],
    },
    {
      id: 'app-kalkulator',
      name: 'Kalkulator Pajak & PPh 21',
      icon: 'calculate',
      developer: 'Tax Helper ID',
      category: 'UTILITIES',
      description: 'Hitung estimasi pajak penghasilan dan potongan BPJS cepat.',
      version: '1.1.0',
      entryUrl: 'https://miniapp.willow.app/tax-calc',
      permissions: [],
    },
  ]

  @Get()
  async list(@Query('category') category?: string) {
    const normalized = category?.trim().toUpperCase()
    if (!normalized || normalized === 'ALL') {
      return [...this.catalog]
    }
    return this.catalog.filter((app) => app.category === normalized)
  }

  @Get(':id')
  async getDetails(@RawIdParam() id: string) {
    if (!id || !id.trim()) throw Errors.notFound('Mini app')
    const app = this.catalog.find((a) => a.id === id)
    if (!app) {
      throw Errors.notFound('Mini app')
    }
    return app
  }

  @Post(':id/launch-token')
  @HttpCode(200)
  async createLaunchToken(
    @CurrentUser() auth: AuthContext,
    @RawIdParam() id: string,
  ) {
    if (!auth?.userId) throw Errors.unauthenticated()
    if (!id || !id.trim()) throw Errors.notFound('Mini app')

    const app = this.catalog.find((a) => a.id === id)
    if (!app) {
      throw Errors.notFound('Mini app')
    }

    const launchSessionId = randomUUID()
    const authToken = `mat_${launchSessionId}_${app.id}_${auth.userId}`
    return {
      miniAppId: app.id,
      launchSessionId,
      authToken,
      expiresAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
    }
  }
}
