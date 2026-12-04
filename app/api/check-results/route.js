import { NextResponse } from 'next/server';
import { getPendingPicks, resolvePick } from '@/lib/db';
import { normalizeTeamName } from '@/lib/team-matcher';
import { LEAGUE_MAP } from '@/lib/providers/bzzoiro';

export const runtime = 'nodejs';
export const maxDuration = 60;

const HOST = 'https://sports.bzzoiro.com';
const FINISHED_RE = /^(finished|ft|full.?time|final|ended|complete)$/i;

async function fetchEventResult(fixtureId, homeTeam, awayTeam, kickoffDate) {
  let cleanId = String(fixtureId);
  let isOpenFootball = false;
  let leagueCode = null;

  if (cleanId.startsWith('of|')) {
    isOpenFootball = true;
    const parts = cleanId.split('|');
    leagueCode = parts[1];
  } else {
    cleanId = cleanId.replace(/^bsd\|/, '');
  }

  if (!isOpenFootball) {
    try {
      const res = await fetch(`${HOST}/api/v2/events/${cleanId}/`, {
        headers: { Authorization: `Token ${process.env.BZZOIRO_API_KEY}` },
        next: { revalidate: 0 },
      });
      if (res.ok) {
        const json = await res.json();
        if (FINISHED_RE.test(String(json.status || ''))) return json;
        if (json.home_score != null && json.away_score != null) return json;
      } else {
        console.error(`[fetch-direct] ${cleanId} -> HTTP ${res.status}`);
      }
    } catch (e) {
      console.error(`[fetch-direct] ${cleanId} -> ${e.message}`);
    }
  }

  const prevDateStr = new Date(kickoffDate.getTime() - 864e5).toISOString().slice(0, 10);
  const nextDateStr = new Date(kickoffDate.getTime() + 864e5).toISOString().slice(0, 10);
  const bsdLeagueId = LEAGUE_MAP[leagueCode];

  let url = `${HOST}/api/v2/events/?date_from=${prevDateStr}&date_to=${nextDateStr}&limit=300`;
  if (bsdLeagueId) url += `&league_id=${bsdLeagueId}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Token ${process.env.BZZOIRO_API_KEY}` },
      next: { revalidate: 0 },
    });

    if (!res.ok) {
      console.error(`[fetch-fallback] ${cleanId} -> HTTP ${res.status} ${url}`);
      return null;
    }

    const json = await res.json();
    const events = json.results || [];

    const normHome = normalizeTeamName(homeTeam);
    const normAway = normalizeTeamName(awayTeam);

    const match = events.find(e => {
      const eHome = normalizeTeamName(e.home_team);
      const eAway = normalizeTeamName(e.away_team);
      const homeMatch = eHome.includes(normHome) || normHome.includes(eHome);
      const awayMatch = eAway.includes(normAway) || normAway.includes(eAway);
      return homeMatch && awayMatch;
    });

    if (match) return match;
    console.error(`[fetch-fallback] ${cleanId} -> no team match among ${events.length} events (${prevDateStr}..${nextDateStr})`);
  } catch (e) {
    console.error(`[fetch-fallback] ${cleanId} -> ${e.message}`);
  }

  return null;
}

export async function GET(request) {
  const url = new URL(request.url);
  const secret = url.searchParams.get('secret');
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const pending = await getPendingPicks();
  let resolved = 0, pendingStill = 0, errors = 0;
  const diagnostics = [];

  for (const pick of pending) {
    const diag = { id: pick.id, fixture_id: pick.fixture_id, home: pick.home_team, away: pick.away_team };
    try {
      const event = await fetchEventResult(pick.fixture_id, pick.home_team, pick.away_team, pick.kickoff);

      if (!event) {
        diag.reason = 'provider_returned_nothing';
        diagnostics.push(diag); pendingStill++; continue;
      }

      diag.status = event.status;
      diag.raw_scores = `${event.home_score}-${event.away_score}`;

      if (event.home_score == null || event.away_score == null) {
        diag.reason = 'scores_null';
        diagnostics.push(diag); pendingStill++; continue;
      }

      if (!FINISHED_RE.test(String(event.status || ''))) {
        diag.reason = `status_not_finished:${event.status}`;
        diagnostics.push(diag); pendingStill++; continue;
      }

      const total = Number(event.home_score) + Number(event.away_score);
      if (!Number.isFinite(total)) {
        diag.reason = 'scores_not_numeric';
        diagnostics.push(diag); errors++; continue;
      }

      const outcome = total >= 2 ? 'hit' : 'miss';
      await resolvePick(pick.id, outcome, `${event.home_score}-${event.away_score}`);
      diag.reason = 'resolved'; diag.outcome = outcome;
      diagnostics.push(diag); resolved++;
    } catch (e) {
      diag.reason = `error:${e.message}`;
      diagnostics.push(diag); errors++;
    }
  }

  return NextResponse.json({
    ok: true,
    checked: pending.length,
    resolved,
    pendingStill,
    errors,
    diagnostics,
  });
}
