import { Module } from '@nestjs/common'
import { MediaController } from './media.controller'
import { MediaStorageService } from './media-storage.service'
import { PrismaModule } from '../prisma/prisma.module'
import { AuthModule } from '../auth/auth.module'
import { AuthzModule } from '../authz/authz.module'

@Module({
  imports: [PrismaModule, AuthModule, AuthzModule],
  controllers: [MediaController],
  providers: [MediaStorageService],
  exports: [MediaStorageService],
})
export class MediaModule {}
