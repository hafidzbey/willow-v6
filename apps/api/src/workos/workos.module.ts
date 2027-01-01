import { Module } from '@nestjs/common'
import { PrismaModule } from '../prisma/prisma.module'
import { AuthzModule } from '../authz/authz.module'
import { WorkOSController } from './workos.controller'
import { WorkOSService } from './workos.service'

@Module({
  imports: [PrismaModule, AuthzModule],
  controllers: [WorkOSController],
  providers: [WorkOSService],
  exports: [WorkOSService],
})
export class WorkOSModule {}
