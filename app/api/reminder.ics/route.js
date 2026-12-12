import { buildReminderIcs } from '../../../lib/ui/ical.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request) {
  const url = new URL(request.url);
  const sp = url.searchParams;
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.trim() || url.origin;
  const result = buildReminderIcs({
    currency: sp.get('c'),
    bill: sp.get('b'),
    dueDate: sp.get('d'),
    wallet: sp.get('w'),
    exchangeFeePct: sp.get('x'),
    preset: sp.get('s'),
    origin,
  });

  if (!result.ok) {
    return Response.json({ message: result.message }, {
      status: result.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  return new Response(result.body, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="covered-reminder.ics"',
      'X-Reminder-Start-Date': result.startDate,
      'Cache-Control': 'no-store',
    },
  });
}
