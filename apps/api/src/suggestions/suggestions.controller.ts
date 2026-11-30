import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { SUGGESTION_KINDS, type SuggestionKind } from '@rupashree/shared';
import { z } from 'zod';
import type { SessionUser } from '../db/db.service';
import { badRequest } from '../http';
import { SuggestionsService } from './suggestions.service';

const requestSchema = z.object({
  kind: z.enum(SUGGESTION_KINDS),
  reasonIds: z.array(z.string()).optional(),
  notes: z.string().max(4000).optional(),
  rejectReason: z.string().max(1000).optional(),
});

@Controller()
export class SuggestionsController {
  constructor(@Inject(SuggestionsService) private readonly suggestions: SuggestionsService) {}

  @Post('applications/:id/suggestions')
  @HttpCode(200)
  create(@Req() req: { user: SessionUser }, @Param('id') id: string, @Body() body: unknown) {
    parseId(id);
    return this.suggestions.enqueue(req.user, id, parse(requestSchema, body));
  }

  @Get('applications/:id/suggestions')
  current(
    @Req() req: { user: SessionUser },
    @Param('id') id: string,
    @Query('kind') kind?: string,
    @Query('inputHash') inputHash?: string,
  ) {
    parseId(id);
    if (!kind || !SUGGESTION_KINDS.includes(kind as SuggestionKind) || !inputHash) {
      badRequest('খসড়ার ধরন আর হ্যাশ দিন।');
    }
    return this.suggestions.byHash(req.user, id, kind as SuggestionKind, inputHash);
  }

  @Post('applications/:id/suggestions/:suggestionId/outcome')
  @HttpCode(200)
  outcome(
    @Req() req: { user: SessionUser },
    @Param('id') id: string,
    @Param('suggestionId') suggestionId: string,
    @Body() body: unknown,
  ) {
    parseId(id);
    parseId(suggestionId);
    const parsed = z.object({ outcome: z.enum(['ACCEPTED', 'EDITED', 'IGNORED']) }).safeParse(body);
    if (!parsed.success) badRequest('খসড়া রাখা, বদলানো, না বাদ দেওয়া — একটা বেছে নিন।');
    return this.suggestions.recordOutcome(req.user, id, suggestionId, parsed.data.outcome);
  }
}

function parseId(id: string) {
  if (!z.string().uuid().safeParse(id).success) badRequest('আবেদনের নম্বর ঠিক নয়।');
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) badRequest('তথ্যটা ঠিকমতো ভরা হয়নি।');
  return result.data;
}
