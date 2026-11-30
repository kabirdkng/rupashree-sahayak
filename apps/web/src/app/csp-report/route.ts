import { NextResponse } from 'next/server';

// Legacy `report-uri` payloads arrive as `{"csp-report": {...}}`. Only the three fields
// below are read; cookies and the rest of the report are ignored on purpose.
type CspReport = {
  'blocked-uri'?: unknown;
  'violated-directive'?: unknown;
  'document-uri'?: unknown;
};

type CspReportBody = {
  'csp-report'?: CspReport;
};

const MAX_FIELD_LENGTH = 300;

// Document and blocked URLs can carry query strings. Strip them so a report cannot put
// applicant filters or other identifiers into the logs.
function asSafeString(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  const withoutQuery = value.split('?')[0].split('#')[0];
  return withoutQuery.length > MAX_FIELD_LENGTH
    ? `${withoutQuery.slice(0, MAX_FIELD_LENGTH)}…`
    : withoutQuery;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as CspReportBody | null;
  const report = body?.['csp-report'];

  if (report) {
    // Rate limiting is out of scope for this PR. This endpoint is public and must be
    // throttled at the edge before it is exposed outside the demo environment.
    console.warn(
      'CSP violation',
      JSON.stringify({
        blockedUri: asSafeString(report['blocked-uri']),
        violatedDirective: asSafeString(report['violated-directive']),
        documentUri: asSafeString(report['document-uri']),
      }),
    );
  }

  return new NextResponse(null, { status: 204 });
}
