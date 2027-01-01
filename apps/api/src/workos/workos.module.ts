import { Module } from '@nestjs/common'
import { PrismaModule } from '../prisma/prisma.module'
import { AuthModule } from '../auth/auth.module'
import { AuthzModule } from '../authz/authz.module'
import { WorkOSController } from './workos.controller'
import { WorkOSService } from './workos.service'

@Module({
  imports: [PrismaModule, AuthModule, AuthzModule],
  controllers: [WorkOSController],
  providers: [WorkOSService],
  exports: [WorkOSService],
})
export class WorkOSModule {}
