import { Body, Controller, Get, HttpCode, Ip, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { LoginResponse, PasswordResponse } from '../domain/api';
import type { Staff } from '../domain/types';
import { AttemptsGuard } from './attempts.guard';
import { ChangePasswordDto, LoginDto, ProfileDto } from './auth.dto';
import { AuthService } from './auth.service';
import { CurrentUser, Public } from './decorators';
import { DEVICE_COOKIE, DEVICE_COOKIE_PATH, DEVICE_TTL_MS } from './device-cookie';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /**
   * Kirish: `{ token, staff }` + HttpOnly qurilma cookie'si (`med_device`, 180 kun, `Path=/api/auth`) — shu brauzerdan
   * muvaffaqiyatli kirgan loginlar (`device-cookie.ts`). Noto'g'ri parol chegarasi, 15 daqiqada (to'g'ri kirish
   * sanalmaydi): cookie'sida shu login bor brauzer — qurilma + login bo'yicha 10 ta; boshqalar — IP + login bo'yicha
   * 10 ta va login bo'yicha (barcha ishonchsiz mijozlar birga) 30 ta. Umumiy oqim — IP bo'yicha daqiqasiga 100 ta.
   */
  @Public()
  @UseGuards(AttemptsGuard)
  @Throttle({ default: { ttl: 60_000, limit: 100 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Ip() ip: string, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<LoginResponse> {
    const device = this.auth.device(req.headers.cookie);
    const out = await this.auth.login(dto.login, dto.password, ip, device);
    res.cookie(DEVICE_COOKIE, this.auth.deviceCookie(device, dto.login), {
      maxAge: DEVICE_TTL_MS,
      path: DEVICE_COOKIE_PATH,
      httpOnly: true,
      sameSite: 'strict',
      secure: req.secure,
    });
    return out;
  }

  /** Kirish sahifasi uchun: klinika nomi/manzili; demo rejimida — tezkor kirish uchun xodimlar ro'yxati. */
  @Public()
  @Get('login-info')
  loginInfo() {
    return this.auth.loginInfo();
  }

  @Get('me')
  me(@CurrentUser() me: Staff) {
    return me;
  }

  @Patch('profile')
  profile(@CurrentUser() me: Staff, @Body() dto: ProfileDto) {
    return this.auth.updateProfile(me, dto);
  }

  /** Parolni almashtirish: `{ ok, token }` — eski tokenlar bekor, shu tab yangi token bilan davom etadi. */
  @UseGuards(AttemptsGuard)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('password')
  @HttpCode(200)
  password(@CurrentUser() me: Staff, @Body() dto: ChangePasswordDto): Promise<PasswordResponse> {
    return this.auth.changePassword(me, dto);
  }
}
