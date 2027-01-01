import { Module } from '@nestjs/common'
import { BusinessController } from './business.controller'
import { BusinessService } from './business.service'
import { AuthModule } from '../auth/auth.module'
import { AuthzModule } from '../authz/authz.module'

@Module({
  imports: [AuthModule, AuthzModule],
  controllers: [BusinessController],
  providers: [BusinessService],
  exports: [BusinessService],
})
export class BusinessModule {}
