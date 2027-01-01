import { Module } from '@nestjs/common'
import { GroupsController } from './groups.controller'
import { GroupsService } from './groups.service'
import { AuthModule } from '../auth/auth.module'

/**
 * `PrismaService`, `AuthzService` and `OutboxService` are global modules, so this one imports only
 * the guard.
 */
@Module({
  imports: [AuthModule],
  controllers: [GroupsController],
  providers: [GroupsService],
  exports: [GroupsService],
})
export class GroupsModule {}
