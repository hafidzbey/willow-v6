import { Global, Module } from '@nestjs/common'
import { OutboxService } from './outbox.service'
import { OutboxPublisher } from './outbox.publisher'
import { InProcessBroker } from '../realtime/broker'
import { REALTIME_BROKER } from '../realtime/tokens'

/**
 * The broker is provided here rather than constructed inside the publisher, so a deployment
 * with more than one API node can substitute a Redis-backed implementation without touching
 * publication logic (ADR-0003).
 */
@Global()
@Module({
  providers: [
    OutboxService,
    OutboxPublisher,
    { provide: REALTIME_BROKER, useClass: InProcessBroker },
  ],
  exports: [OutboxService, OutboxPublisher, REALTIME_BROKER],
})
export class OutboxModule {}
