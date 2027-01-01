import { Module } from '@nestjs/common'
import { CallsController } from './calls.controller'
import { PrismaModule } from '../prisma/prisma.module'
import { AuthModule } from '../auth/auth.module'
import { AuthzModule } from '../authz/authz.module'

@Module({
  imports: [PrismaModule, AuthModule, AuthzModule],
  controllers: [CallsController],
})
export class CallsModule {}
