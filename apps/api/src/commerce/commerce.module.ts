import { Module } from '@nestjs/common'
import { CommerceController } from './commerce.controller'
import { CommerceService } from './commerce.service'
import { AuthModule } from '../auth/auth.module'
import { AuthzModule } from '../authz/authz.module'

@Module({
  imports: [AuthModule, AuthzModule],
  controllers: [CommerceController],
  providers: [CommerceService],
  exports: [CommerceService],
})
export class CommerceModule {}
