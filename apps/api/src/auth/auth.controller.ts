import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import type { SessionUser } from '../db/db.service';
import { badRequest } from '../http';
import { AuthService } from './auth.service';
import { LoginThrottleService } from './login-throttle.service';
import { Public } from './public';
import { buildSessionCookie, clearSessionCookie } from './session-cookie';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

type ResponseHeaders = { setHeader: (name: string, value: string) => void };

type LoginRequest = {
  ip?: string;
  socket?: { remoteAddress?: string };
};

/** Same client, whichever transport wrote the address. */
function clientIp(request: LoginRequest): string {
  const raw = request.ip || request.socket?.remoteAddress || 'unknown';
  return raw.startsWith('::ffff:') ? raw.slice('::ffff:'.length) : raw;
}

/** The key never leaves the process and does not reveal whether the user exists. */
function throttleKey(request: LoginRequest, username: string): string {
  return `${username.trim().toLowerCase()}\u0000${clientIp(request)}`;
}

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(LoginThrottleService) private readonly throttle: LoginThrottleService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() request: LoginRequest,
    @Res({ passthrough: true }) res: ResponseHeaders,
  ) {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) badRequest('নাম আর পাসওয়ার্ড দিন।');
    const key = throttleKey(request, parsed.data.username);
    this.throttle.assertAllowed(key);
    try {
      const session = await this.auth.login(parsed.data.username, parsed.data.password);
      this.throttle.recordSuccess(key);
      res.setHeader('Set-Cookie', buildSessionCookie(session.token));
      // The token stays in the body for API and CLI clients; the browser ignores it.
      return session;
    } catch (error) {
      if (error instanceof UnauthorizedException) this.throttle.recordFailure(key);
      throw error;
    }
  }

  /** Safe with no or an expired session: it always clears the cookie. */
  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: ResponseHeaders) {
    res.setHeader('Set-Cookie', clearSessionCookie());
  }

  @Get('me')
  me(@Req() req: { user: SessionUser }) {
    return req.user;
  }
}
