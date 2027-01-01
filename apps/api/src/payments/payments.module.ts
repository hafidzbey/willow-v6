import { Module } from '@nestjs/common'
import { PaymentsController } from './payments.controller'
import { PrismaModule } from '../prisma/prisma.module'
import { AuthModule } from '../auth/auth.module'
import { AuthzModule } from '../authz/authz.module'

@Module({
  imports: [PrismaModule, AuthModule, AuthzModule],
  controllers: [PaymentsController],
})
export class PaymentsModule {}
