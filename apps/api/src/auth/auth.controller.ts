import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { z } from 'zod';
import type { SessionUser } from '../db/db.service';
import { badRequest } from '../http';
import { AuthService } from './auth.service';
import { Public } from './public';
import { buildSessionCookie, clearSessionCookie } from './session-cookie';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

type ResponseHeaders = { setHeader: (name: string, value: string) => void };

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: ResponseHeaders) {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) badRequest('নাম আর পাসওয়ার্ড দিন।');
    const session = await this.auth.login(parsed.data.username, parsed.data.password);
    res.setHeader('Set-Cookie', buildSessionCookie(session.token));
    // The token stays in the body for API and CLI clients; the browser ignores it.
    return session;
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
