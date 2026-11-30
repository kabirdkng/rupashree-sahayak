import { Controller, Get, Inject, Res } from '@nestjs/common';
import { Public } from './auth/public';
import { DbService } from './db/db.service';
import { aiMode } from './suggestions/llm';
import { SuggestionsService } from './suggestions/suggestions.service';

type JsonResponse = {
  status(code: number): { json(body: unknown): void };
};

@Controller()
export class HealthController {
  constructor(
    @Inject(SuggestionsService) private readonly suggestions: SuggestionsService,
    @Inject(DbService) private readonly db: DbService,
  ) {}

  /** Liveness only: the process is up and can serve HTTP. */
  @Public()
  @Get('health')
  health() {
    if (process.env.NODE_ENV === 'production') return { ok: true };
    return { ok: true, ai: aiMode(), jobs: this.suggestions.mode };
  }

  /** Readiness: the app pool can reach Postgres. No role names, hosts, or error text. */
  @Public()
  @Get('ready')
  async ready(@Res() response: JsonResponse): Promise<void> {
    try {
      await this.db.app.query('SELECT 1');
      response.status(200).json({ ready: true });
    } catch {
      response.status(503).json({ ready: false });
    }
  }
}
