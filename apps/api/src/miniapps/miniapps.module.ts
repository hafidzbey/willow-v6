import { Module } from '@nestjs/common'
import { MiniAppsController } from './miniapps.controller'
import { PrismaModule } from '../prisma/prisma.module'
import { AuthModule } from '../auth/auth.module'

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [MiniAppsController],
})
export class MiniAppsModule {}
