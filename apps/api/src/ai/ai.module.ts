import { Module } from '@nestjs/common'
import { AiController } from './ai.controller'
import { CatchUpService } from './catch-up.service'
import { ConsentService } from './consent.service'
import { KillSwitchService } from './kill-switch.service'
import { MemoryConsistencyService } from './memory-consistency.service'
import { AuthModule } from '../auth/auth.module'

@Module({
  imports: [AuthModule],
  controllers: [AiController],
  providers: [CatchUpService, ConsentService, KillSwitchService, MemoryConsistencyService],
  exports: [CatchUpService, ConsentService, KillSwitchService, MemoryConsistencyService],
})
export class AiModule {}
