import { Module } from '@nestjs/common'
import { JwtModule } from '@nestjs/jwt'
import { env } from '@willow/config'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { AuthGuard } from './auth.guard'
import { OtpService } from './otp.service'
import { TokenService } from './token.service'
import { RateLimitService } from './rate-limit.service'
import { PhoneService } from './phone.service'
import { QrAuthService } from './qr-auth.service'

@Module({
  imports: [
    JwtModule.register({
      global: false,
      secret: env().JWT_SECRET,
      signOptions: { issuer: 'willow', audience: 'willow-app' },
      verifyOptions: { issuer: 'willow', audience: 'willow-app' },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    OtpService,
    TokenService,
    RateLimitService,
    PhoneService,
    QrAuthService,
    AuthGuard,
  ],
  exports: [AuthGuard, TokenService, RateLimitService, PhoneService],
})
export class AuthModule {}
