'use client';

import { useEffect, useMemo, useState } from 'react';

const LEAGUE_LABELS = {
  'eng-pl': 'Premier League',
  'eng-champ': 'Championship',
  'ita-serie-a': 'Serie A',
  'esp-liga': 'La Liga',
  'de-1': 'Bundesliga',
  'ucl': 'Champions League',
  'nl-eredivisie': 'Eredivisie',
  'pt-primeira': 'Primeira Liga',
  'fr-1': 'Ligue 1',
};

const HARD_FLOOR = 79;
const MAX_DAYS = 14;

function ymd(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function todayStr() { return ymd(new Date()); }
function maxDateStr() { const d = new Date(); d.setDate(d.getDate() + MAX_DAYS); return ymd(d); }

function Spinner() {
  return (
    <span style={{ display: 'inline-block', width: '28px', height: '28px', border: '3px solid rgba(255,255,255,0.15)', borderTopColor: 'rgba(255,255,255,0.9)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
  );
}

export default function HPercentPage() {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [fromDate, setFromDate] = useState(todayStr());
  const [toDate, setToDate] = useState(maxDateStr());
  const [leagueFilter, setLeagueFilter] = useState('all');
  const [minPct, setMinPct] = useState(HARD_FLOOR);
  const [selected, setSelected] = useState(new Set());
  const [copyFormat, setCopyFormat] = useState('text');
  const [copied, setCopied] = useState(false);

  async function load({ log = false } = {}) {
    setLoading(true); setError(null); setSelected(new Set());
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leagues: null, from: fromDate, to: toDate, market: 'over15', log }),
      });
      if (!res.ok) throw new Error(await res.text());
      setData(await res.json());
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }

  useEffect(() => { load({ log: false }); }, []);

  const filtered = useMemo(() => {
    if (!data?.results) return [];
    return data.results
      .filter((r) => Number(r.score) >= Math.max(HARD_FLOOR, minPct))
      .filter((r) => leagueFilter === 'all' || r.leagueName === LEAGUE_LABELS[leagueFilter] || r.leagueId === leagueFilter)
      .sort((a, b) => b.score - a.score);
  }, [data, minPct, leagueFilter]);

  function toggle(id) {
    setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function toggleAll() {
    setSelected((prev) => prev.size === filtered.length ? new Set() : new Set(filtered.map((r) => r.fixtureId)));
  }
  function buildText() {
    return filtered.filter((r) => selected.has(r.fixtureId)).map((r) => {
      const date = new Date(r.kickoff).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      return `${r.homeTeamName} vs ${r.awayTeamName} · ${r.score}% · ${r.leagueName} · ${date}`;
    }).join('\n');
  }
  function buildCsv() {
    const rows = filtered.filter((r) => selected.has(r.fixtureId)).map((r) => `${r.homeTeamName},${r.awayTeamName},${r.score},${r.leagueName},${r.kickoff}`);
    return ['home,away,probability,league,kickoff', ...rows].join('\n');
  }
  async function copySelected() {
    const text = copyFormat === 'csv' ? buildCsv() : buildText();
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch (e) { setError('Clipboard: ' + e.message); }
  }
  function onFromChange(v) { setFromDate(v); if (v > toDate) setToDate(v); }
  function onToChange(v) { setToDate(v); if (v < fromDate) setFromDate(v); }
  function resetRange() { setFromDate(todayStr()); setToDate(maxDateStr()); }

  const selectedCount = selected.size;
  const allSelected = filtered.length > 0 && selectedCount === filtered.length;

  return (
    <main style={{ minHeight: '100vh', background: '#000', color: '#fff', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'fixed', inset: 0, zIndex: -10, pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', top: '-10%', left: '-10%', width: '40rem', height: '40rem', borderRadius: '9999px', background: 'rgba(250,180,30,0.12)', filter: 'blur(120px)' }} />
        <div style={{ position: 'absolute', bottom: '-10%', left: '20%', width: '40rem', height: '40rem', borderRadius: '9999px', background: 'rgba(59,130,246,0.1)', filter: 'blur(120px)' }} />
      </div>
      <div style={{ maxWidth: '72rem', margin: '0 auto', padding: '1rem', position: 'relative' }}>
        <header style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>H-percent</h1>
            <a href="/" style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.1)', padding: '0.25rem 0.5rem', borderRadius: '0.25rem', color: '#9ca3af', textDecoration: 'none' }}>← Scanner</a>
            <a href="/admin" style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.1)', padding: '0.25rem 0.5rem', borderRadius: '0.25rem', color: '#9ca3af', textDecoration: 'none' }}>Admin</a>
          </div>
          <p style={{ marginTop: '0.5rem', fontSize: '0.875rem', color: '#9ca3af' }}>
            Every O1.5 pick across all leagues, hard floor at {HARD_FLOOR}%. Tick the ones you like, copy, done.
          </p>
          {data && (
            <p style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.25rem' }}>
              {data.totalFixtures} fixtures scanned · {new Date(data.scannedAt).toLocaleTimeString()} · {filtered.length} above {Math.max(HARD_FLOOR, minPct)}%
            </p>
          )}
        </header>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '9999px', padding: '0.375rem 0.5rem 0.375rem 1rem' }}>
            <span style={{ fontSize: '0.75rem', color: '#9ca3af', fontWeight: 500 }}>From</span>
            <input type="date" value={fromDate} min={todayStr()} max={maxDateStr()} onChange={(e) => onFromChange(e.target.value)} style={{ background: 'transparent', color: '#fff', border: 'none', outline: 'none', fontSize: '0.875rem', colorScheme: 'dark' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '9999px', padding: '0.375rem 0.5rem 0.375rem 1rem' }}>
            <span style={{ fontSize: '0.75rem', color: '#9ca3af', fontWeight: 500 }}>To</span>
            <input type="date" value={toDate} min={fromDate || todayStr()} max={maxDateStr()} onChange={(e) => onToChange(e.target.value)} style={{ background: 'transparent', color: '#fff', border: 'none', outline: 'none', fontSize: '0.875rem', colorScheme: 'dark' }} />
          </div>
          <select value={leagueFilter} onChange={(e) => setLeagueFilter(e.target.value)} style={{ background: 'rgba(255,255,255,0.05)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '9999px', padding: '0.4rem 0.75rem', fontSize: '0.875rem' }}>
            <option value="all">All leagues</option>
            {Object.entries(LEAGUE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={minPct} onChange={(e) => setMinPct(Number(e.target.value))} style={{ background: 'rgba(255,255,255,0.05)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '9999px', padding: '0.4rem 0.75rem', fontSize: '0.875rem' }}>
            <option value={79}>≥ 79%</option>
            <option value={82}>≥ 82%</option>
            <option value={85}>≥ 85%</option>
            <option value={88}>≥ 88%</option>
          </select>
          <button onClick={resetRange} disabled={loading} style={{ padding: '0.375rem 0.875rem', fontSize: '0.75rem', fontWeight: 500, borderRadius: '9999px', background: 'transparent', color: '#9ca3af', border: '1px solid rgba(255,255,255,0.1)', cursor: 'pointer' }}>Reset range</button>
          <button onClick={() => load({ log: false })} disabled={loading} style={{ padding: '0.4rem 1rem', fontSize: '0.75rem', fontWeight: 600, borderRadius: '9999px', background: 'transparent', color: '#9ca3af', border: '1px solid rgba(255,255,255,0.15)', cursor: 'pointer' }}>{loading ? 'Loading…' : 'Reload (view only)'}</button>
        </div>

        {error && (<div style={{ padding: '1rem', background: 'rgba(127,29,29,0.5)', border: '1px solid rgba(127,29,29,0.5)', color: '#fca5a5', borderRadius: '1rem', marginBottom: '1rem', fontSize: '0.875rem' }}>{error}</div>)}
        {loading && (<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '4rem 1rem', gap: '1rem' }}><Spinner /><p style={{ color: '#9ca3af', fontSize: '0.875rem', fontWeight: 500 }}>Scanning all leagues…</p></div>)}
        {!loading && data && filtered.length === 0 && (<p style={{ color: '#9ca3af', fontSize: '0.875rem' }}>No picks at or above {Math.max(HARD_FLOOR, minPct)}% in this window.</p>)}

        {!loading && filtered.length > 0 && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', fontSize: '0.875rem', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', textAlign: 'left' }}>
                    <th style={{ padding: '0.5rem', width: '2rem' }}><input type="checkbox" checked={allSelected} onChange={toggleAll} /></th>
                    <th style={{ padding: '0.5rem', color: '#6b7280', fontWeight: 500, width: '2rem' }}>#</th>
                    <th style={{ padding: '0.5rem', color: '#6b7280', fontWeight: 500 }}>Match</th>
                    <th style={{ padding: '0.5rem', color: '#6b7280', fontWeight: 500 }}>League</th>
                    <th style={{ padding: '0.5rem', color: '#6b7280', fontWeight: 500 }}>Date</th>
                    <th style={{ padding: '0.5rem', color: '#6b7280', fontWeight: 500, textAlign: 'right' }}>1.5 %</th>
                    <th style={{ padding: '0.5rem', color: '#6b7280', fontWeight: 500 }}>Why</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r, i) => {
                    const isSel = selected.has(r.fixtureId);
                    return (
                      <tr key={r.fixtureId} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', background: isSel ? 'rgba(250,204,21,0.06)' : 'transparent' }}>
                        <td style={{ padding: '0.75rem 0.5rem' }}><input type="checkbox" checked={isSel} onChange={() => toggle(r.fixtureId)} /></td>
                        <td style={{ padding: '0.75rem 0.5rem', color: '#6b7280', fontSize: '0.75rem' }}>{i + 1}</td>
                        <td style={{ padding: '0.75rem 0.5rem' }}><div style={{ fontWeight: 500 }}>{r.homeTeamName}</div><div style={{ color: '#9ca3af', fontSize: '0.75rem', marginTop: '0.125rem' }}>vs {r.awayTeamName}</div></td>
                        <td style={{ padding: '0.75rem 0.5rem', color: '#9ca3af' }}>{r.leagueName}</td>
                        <td style={{ padding: '0.75rem 0.5rem', color: '#9ca3af', whiteSpace: 'nowrap' }}>{new Date(r.kickoff).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}><span style={{ fontWeight: 'bold' }}>{r.score}%{r.score >= 86 ? ' 🔥' : ''}</span></td>
                        <td style={{ padding: '0.75rem 0.5rem', fontSize: '0.75rem', color: '#9ca3af' }}>{r.reasons.join(' · ')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ position: 'sticky', bottom: '1rem', marginTop: '1.5rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', background: 'rgba(20,20,20,0.9)', border: '1px solid rgba(250,204,21,0.25)', borderRadius: '1rem', padding: '0.75rem 1rem', backdropFilter: 'blur(8px)' }}>
              <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>{selectedCount} selected</span>
              <select value={copyFormat} onChange={(e) => setCopyFormat(e.target.value)} style={{ background: 'rgba(255,255,255,0.05)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '9999px', padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}>
                <option value="text">Format: plain text</option>
                <option value="csv">Format: CSV</option>
              </select>
              <button onClick={copySelected} disabled={selectedCount === 0} style={{ padding: '0.5rem 1rem', fontSize: '0.8rem', fontWeight: 600, borderRadius: '9999px', color: selectedCount === 0 ? '#6b7280' : '#000', background: selectedCount === 0 ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, rgba(250,204,21,0.95), rgba(250,180,30,0.85))', border: 'none', cursor: selectedCount === 0 ? 'not-allowed' : 'pointer' }}>{copied ? '✓ Copied' : 'Copy selected'}</button>
              <button onClick={() => setSelected(new Set())} disabled={selectedCount === 0} style={{ padding: '0.5rem 1rem', fontSize: '0.8rem', borderRadius: '9999px', background: 'transparent', color: '#9ca3af', border: '1px solid rgba(255,255,255,0.1)', cursor: selectedCount === 0 ? 'not-allowed' : 'pointer' }}>Clear</button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
