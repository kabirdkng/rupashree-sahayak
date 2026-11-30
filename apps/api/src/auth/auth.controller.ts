import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import type { SessionUser } from '../db/db.service';
import { badRequest } from '../http';
import { AuthService } from './auth.service';
import { Public } from './public';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown) {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) badRequest('নাম আর পাসওয়ার্ড দিন।');
    return this.auth.login(parsed.data.username, parsed.data.password);
  }

  @Get('me')
  me(@Req() req: { user: SessionUser }) {
    return req.user;
  }
}
