import { Controller, Get, Inject } from '@nestjs/common';
import { Public } from './auth/public';
import { aiMode } from './suggestions/llm';
import { SuggestionsService } from './suggestions/suggestions.service';

@Controller()
export class HealthController {
  constructor(@Inject(SuggestionsService) private readonly suggestions: SuggestionsService) {}

  @Public()
  @Get('health')
  health() {
    if (process.env.NODE_ENV === 'production') return { ok: true };
    return { ok: true, ai: aiMode(), jobs: this.suggestions.mode };
  }
}
