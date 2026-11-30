import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Role } from '@rupashree/shared';
import { DbService, type SessionUser } from '../db/db.service';

@Injectable()
export class AuthService {
  constructor(@Inject(DbService) private readonly db: DbService) {}

  async login(username: string, password: string): Promise<{ token: string; user: SessionUser }> {
    const found = await this.db.asAdmin(async (client) => {
      const result = await client.query(
        `SELECT id, username, role, block_id, name_bn, password_hash FROM users WHERE username = $1`,
        [username.trim()],
      );
      return result.rows[0] as
        | { id: string; username: string; role: Role; block_id: string; name_bn: string; password_hash: string }
        | undefined;
    });
    if (!found || !(await bcrypt.compare(password, found.password_hash))) {
      throw new UnauthorizedException({
        message: 'Bad credentials',
        messageBn: 'নাম বা পাসওয়ার্ড মিলছে না।',
      });
    }
    const user: SessionUser = {
      id: found.id,
      username: found.username,
      role: found.role,
      blockId: found.block_id,
      nameBn: found.name_bn,
    };
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error('JWT_SECRET is not set');
    const token = jwt.sign(user, secret, { expiresIn: '12h', subject: user.id });
    return { token, user };
  }

  verify(token: string): SessionUser {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new UnauthorizedException();
    try {
      const payload = jwt.verify(token, secret) as SessionUser & { sub?: string };
      if (!payload.id || !payload.role || !payload.blockId) throw new Error('incomplete token');
      return {
        id: payload.id,
        username: payload.username,
        role: payload.role,
        blockId: payload.blockId,
        nameBn: payload.nameBn,
      };
    } catch {
      throw new UnauthorizedException({ message: 'Unauthorized', messageBn: 'আবার ঢুকতে হবে।' });
    }
  }
}
