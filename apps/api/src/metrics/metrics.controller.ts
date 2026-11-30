import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { SessionUser } from '../db/db.service';
import { MetricsService } from './metrics.service';

@Controller()
export class MetricsController {
  constructor(@Inject(MetricsService) private readonly metrics: MetricsService) {}

  @Get('metrics')
  summary(@Req() req: { user: SessionUser }) {
    return this.metrics.summary(req.user);
  }
}
