import { NextResponse } from 'next/server';
import { getSyncyHealthSnapshot } from '@/lib/syncy/ai-provider';

/**
 * Internal read-only provider health diagnostic endpoint.
 * Guarded so ordinary users never see internal provider diagnostics in production.
 */
export async function GET(request: Request) {
  const configuredToken = process.env.SYNCY_HEALTH_TOKEN?.trim();
  const providedToken = request.headers.get('x-syncy-health-token')?.trim();
  const isDev = process.env.NODE_ENV !== 'production';

  const authorized =
    (Boolean(configuredToken) && providedToken === configuredToken) ||
    (isDev && !configuredToken);

  if (!authorized) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return NextResponse.json(getSyncyHealthSnapshot());
}
