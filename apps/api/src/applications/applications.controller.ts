import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import type { SessionUser } from '../db/db.service';
import { badRequest } from '../http';
import { actSchema, assignSchema, enquirySchema, WorkflowService } from './workflow.service';
import { ApplicationsService, createApplicationSchema } from './applications.service';

@Controller()
export class ApplicationsController {
  constructor(
    @Inject(ApplicationsService) private readonly applications: ApplicationsService,
    @Inject(WorkflowService) private readonly workflow: WorkflowService,
  ) {}

  @Get('meta')
  meta(@Req() req: { user: SessionUser }) {
    return this.applications.meta(req.user);
  }

  @Get('applications')
  list(
    @Req() req: { user: SessionUser },
    @Query('filter') filter?: string,
    @Query('gpId') gpId?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.applications.list(req.user, {
      filter,
      gpId,
      limit: parseLimit(limit),
      offset: parseOffset(offset),
    });
  }

  @Get('applications/:id')
  get(@Req() req: { user: SessionUser }, @Param('id') id: string) {
    parseId(id);
    return this.applications.get(req.user, id);
  }

  @Post('applications')
  create(@Req() req: { user: SessionUser }, @Body() body: unknown) {
    return this.applications.create(req.user, parse(createApplicationSchema, body));
  }

  @Post('applications/:id/decisions')
  @HttpCode(200)
  decide(@Req() req: { user: SessionUser }, @Param('id') id: string, @Body() body: unknown) {
    parseId(id);
    return this.workflow.act(req.user, id, parse(actSchema, body));
  }

  @Post('applications/:id/assign')
  @HttpCode(200)
  assign(@Req() req: { user: SessionUser }, @Param('id') id: string, @Body() body: unknown) {
    parseId(id);
    return this.workflow.assign(req.user, id, parse(assignSchema, body));
  }

  @Put('applications/:id/enquiry-draft')
  saveDraft(@Req() req: { user: SessionUser }, @Param('id') id: string, @Body() body: unknown) {
    parseId(id);
    return this.applications.saveDraft(req.user, id, body);
  }

  @Post('applications/:id/enquiry')
  @HttpCode(200)
  enquiry(@Req() req: { user: SessionUser }, @Param('id') id: string, @Body() body: unknown) {
    parseId(id);
    return this.workflow.submitEnquiry(req.user, id, parse(enquirySchema, body));
  }

  @Get('applications/:id/events')
  events(@Req() req: { user: SessionUser }, @Param('id') id: string) {
    parseId(id);
    return this.applications.history(req.user, id);
  }
}

const idSchema = z.string().uuid();

function parseLimit(value: string | undefined): number | undefined {
  if (value === undefined || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) badRequest('সীমাটা ঠিক নয়।');
  return Math.min(parsed, 500);
}

function parseOffset(value: string | undefined): number | undefined {
  if (value === undefined || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) badRequest('শুরুর জায়গাটা ঠিক নয়।');
  return parsed;
}

function parseId(id: string) {
  if (!idSchema.safeParse(id).success) badRequest('আবেদনের নম্বর ঠিক নয়।');
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) badRequest('তথ্যটা ঠিকমতো ভরা হয়নি।');
  return result.data;
}
