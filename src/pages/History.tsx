import { useMemo, useState } from 'react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Card, CardHead, EmptyState, IconButton, Sheet } from '../components/ui';
import { Icon } from '../components/Icon';
import {
  entriesForMonth,
  entriesForYear,
  monthlyTotals,
  summarize,
  type Rounding,
} from '../lib/calc';
import { monthKey } from '../lib/dates';
import {
  formatDateDE,
  formatEuro,
  formatHours,
  formatMonth,
  monthShortName,
} from '../lib/format';
import { buildCsv, csvFileName, downloadText } from '../lib/csv';
import type { WorkEntry } from '../lib/types';

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

function weekday(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  return WEEKDAYS[new Date(year, month - 1, day).getDay()];
}

export function History({
  onNewEntry,
  onEdit,
}: {
  onNewEntry: () => void;
  onEdit: (entry: WorkEntry) => void;
}) {
  const { entries, settings, pendingSyncCount } = useApp();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [filter, setFilter] = useState<'all' | string>('all');
  const [printMonth, setPrintMonth] = useState<string | null>(null);

  const yearEntries = useMemo(() => entriesForYear(entries, year), [entries, year]);
  const monthly = useMemo(
    () => monthlyTotals(yearEntries, year, settings.rounding),
    [yearEntries, year, settings.rounding],
  );
  const yearTotals = useMemo(
    () => summarize(yearEntries, settings.rounding),
    [yearEntries, settings.rounding],
  );

  const months = useMemo(
    () => Array.from(new Set(yearEntries.map((entry) => entry.date.slice(0, 7)))).sort((a, b) => b.localeCompare(a)),
    [yearEntries],
  );

  const filtered = useMemo(() => {
    const base = filter === 'all' ? yearEntries : entriesForMonth(entries, filter);
    return [...base].sort((a, b) => `${b.date}T${b.start}`.localeCompare(`${a.date}T${a.start}`));
  }, [entries, filter, yearEntries]);

  const filteredTotals = useMemo(
    () => summarize(filtered, settings.rounding),
    [filtered, settings.rounding],
  );

  const groups = useMemo(() => {
    const map = new Map<string, WorkEntry[]>();
    for (const entry of filtered) {
      const key = entry.date.slice(0, 7);
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const limit = settings.monthlyLimitCents;
  const maxValue = Math.max(
    limit * 1.15,
    ...monthly.map((bucket) => bucket.wageCents * 1.1),
    10_000,
  );
  const limitPosition = Math.min(100, (limit / maxValue) * 100);
  const newestMonth = months[0] ?? monthKey(new Date());

  function handleExportCsv() {
    const sorted = [...filtered].sort((a, b) => `${a.date}T${a.start}`.localeCompare(`${b.date}T${b.start}`));
    downloadText(csvFileName(filter === 'all' ? String(year) : filter), buildCsv(sorted, settings.rounding), 'text/csv;charset=utf-8');
  }

  function handlePrint() {
    setPrintMonth(filter === 'all' ? newestMonth : filter);
  }

  const printEntries = printMonth ? entriesForMonth(entries, printMonth) : [];

  return (
    <div className="page">
      <Card>
        <CardHead
          title="Verdienst pro Monat"
          sub={`Jahr ${year} · Balken = Lohn, Linie = ${formatEuro(limit)}`}
          right={
            <div className="month-nav">
              <IconButton
                name="chevron-left"
                label="Vorheriges Jahr"
                className="icon-btn--small"
                onClick={() => {
                  setYear((current) => current - 1);
                  setFilter('all');
                }}
              />
              <IconButton
                name="chevron-right"
                label="Nächstes Jahr"
                className="icon-btn--small"
                onClick={() => {
                  setYear((current) => current + 1);
                  setFilter('all');
                }}
              />
            </div>
          }
        />

        <div className="chart">
          <div className="chart-bars">
            <div className="chart-line" style={{ bottom: `${limitPosition.toFixed(1)}%` }} />
            {monthly.map((bucket, index) => {
              const height = bucket.wageCents > 0 ? Math.max(3, (bucket.wageCents / maxValue) * 100) : 0;
              const tone =
                bucket.wageCents > limit ? 'bar--over' : bucket.wageCents >= limit * 0.9 ? 'bar--warn' : '';
              return (
                <div
                  key={index}
                  className="bar-wrap"
                  title={`${monthShortName(index)} ${year}: ${formatEuro(bucket.wageCents)} · ${formatHours(bucket.minutes)}`}
                >
                  <div className={`bar ${tone}`.trim()} style={{ height: `${height.toFixed(1)}%` }} />
                </div>
              );
            })}
          </div>
          <div className="chart-labels">
            {monthly.map((_, index) => (
              <span key={index} className="chart-label">
                {monthShortName(index)}
              </span>
            ))}
          </div>
        </div>

        <div className="limit-meta">
          <span>
            {yearTotals.count} {yearTotals.count === 1 ? 'Eintrag' : 'Einträge'} ·{' '}
            {formatHours(yearTotals.minutes)}
          </span>
          <span className="mono">{formatEuro(yearTotals.totalCents)}</span>
        </div>
      </Card>

      <div className="filter-row">
        <label className="field" htmlFor="month-filter">
          <span className="field-label">Monat filtern</span>
          <select
            id="month-filter"
            className="select"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">Alle Monate</option>
            {months.map((month) => (
              <option key={month} value={month}>
                {formatMonth(month)}
              </option>
            ))}
          </select>
        </label>
        <Button icon={<Icon name="plus" size={18} />} onClick={onNewEntry} className="btn--quiet" style={{ minHeight: 48 }}>
          Neu
        </Button>
      </div>

      <div className="backup-grid">
        <Button variant="secondary" icon={<Icon name="download" size={18} />} onClick={handleExportCsv}>
          CSV-Export
        </Button>
        <Button variant="secondary" icon={<Icon name="print" size={18} />} onClick={handlePrint}>
          Stundenzettel
        </Button>
      </div>

      <div className="summary-bar">
        <span>
          {filteredTotals.count} {filteredTotals.count === 1 ? 'Eintrag' : 'Einträge'}
        </span>
        <span className="mono">
          {formatHours(filteredTotals.minutes)} · {formatEuro(filteredTotals.totalCents)}
        </span>
      </div>

      {pendingSyncCount > 0 ? (
        <div className="sync-note">
          <span>
            <Icon name="cloud-off" size={16} /> {pendingSyncCount} Termin
            {pendingSyncCount === 1 ? '' : 'e'} noch nicht im Kalender
          </span>
          <Badge tone="warning">ausstehend</Badge>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState title="Keine Schichten in diesem Zeitraum">
          Trage deine erste Schicht ein — oben links oder über „Neu“.
        </EmptyState>
      ) : (
        <div className="list">
          {groups.map(([month, list]) => {
            const totals = summarize(list, settings.rounding);
            return (
              <div key={month}>
                <div className="month-head">
                  <span>{formatMonth(month)}</span>
                  <span className="mono">
                    {formatHours(totals.minutes)} · {formatEuro(totals.totalCents)}
                  </span>
                </div>
                <div className="list">
                  {list.map((entry) => {
                    const totalsForEntry = summarize([entry], settings.rounding);
                    return (
                      <article
                        key={entry.id}
                        className="entry"
                        role="button"
                        tabIndex={0}
                        onClick={() => onEdit(entry)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onEdit(entry);
                          }
                        }}
                      >
                        <div className="entry-main">
                          <div className="entry-date">
                            {weekday(entry.date)}, {formatDateDE(entry.date).split(', ')[1]}
                            {entry.calendar?.pending ? (
                              <span className="entry-sync" title="Kalender-Sync ausstehend">
                                <Icon name="cloud-off" size={13} />
                              </span>
                            ) : entry.calendar?.eventId ? (
                              <span className="entry-sync entry-sync--ok" title="Im Google Kalender">
                                <Icon name="cloud" size={13} />
                              </span>
                            ) : null}
                          </div>
                          <div className="entry-meta">
                            <span>
                              {entry.start} – {entry.end}
                            </span>
                            {entry.breakMin > 0 ? <span>{entry.breakMin} min Pause</span> : null}
                            <span>{formatEuro(entry.rateCents)}/h</span>
                          </div>
                          {entry.note ? <div className="entry-note">{entry.note}</div> : null}
                          {entry.tipsCents > 0 ? (
                            <span className="entry-tip">+{formatEuro(entry.tipsCents)} Trinkgeld</span>
                          ) : null}
                        </div>
                        <div className="entry-right">
                          <div className="entry-money">
                            <span className="entry-amount">{formatEuro(totalsForEntry.totalCents)}</span>
                            <span className="entry-hours">{formatHours(totalsForEntry.minutes)}</span>
                          </div>
                          <span className="icon-btn icon-btn--small icon-btn--tiny" aria-hidden="true">
                            <Icon name="edit" size={18} />
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Sheet
        open={Boolean(printMonth)}
        onClose={() => setPrintMonth(null)}
        title="Stundenzettel"
        footer={
          <Button icon={<Icon name="print" size={18} />} className="btn--full" onClick={() => window.print()}>
            Jetzt drucken / als PDF sichern
          </Button>
        }
      >
        {printMonth ? (
          <div className="print-area">
            <Timesheet month={printMonth} entries={printEntries} rounding={settings.rounding} />
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

function Timesheet({ month, entries, rounding }: { month: string; entries: WorkEntry[]; rounding: Rounding }) {
  const totals = summarize(entries, rounding);
  const sorted = [...entries].sort((a, b) => `${a.date}T${a.start}`.localeCompare(`${b.date}T${b.start}`));
  return (
    <div className="timesheet">
      <div className="timesheet-head">
        <div>
          <h3 className="card-title">Stundenzettel · {formatMonth(month)}</h3>
          <p className="card-sub">Stundenklar · {formatHours(totals.minutes)} gearbeitet</p>
        </div>
        <div className="mono" style={{ fontSize: 14 }}>
          {formatEuro(totals.totalCents)}
        </div>
      </div>
      <table className="timesheet-table">
        <thead>
          <tr>
            <th>Datum</th>
            <th>Zeit</th>
            <th className="num">Pause</th>
            <th className="num">Std.</th>
            <th className="num">Lohn</th>
            <th className="num">TG</th>
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: 16 }}>
                Keine Einträge in diesem Monat.
              </td>
            </tr>
          ) : (
            sorted.map((entry) => (
              <tr key={entry.id}>
                <td>{formatDateDE(entry.date)}</td>
                <td>
                  {entry.start}–{entry.end}
                </td>
                <td className="num">{entry.breakMin > 0 ? `${entry.breakMin} min` : '–'}</td>
                <td className="num">{formatHours(summarize([entry], rounding).minutes)}</td>
                <td className="num">{formatEuro(summarize([entry], rounding).wageCents)}</td>
                <td className="num">{entry.tipsCents > 0 ? formatEuro(entry.tipsCents) : '–'}</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>
              <strong>Summe</strong>
            </td>
            <td className="num">
              <strong>{formatHours(totals.minutes)}</strong>
            </td>
            <td className="num">
              <strong>{formatEuro(totals.wageCents)}</strong>
            </td>
            <td className="num">
              <strong>{formatEuro(totals.tipsCents)}</strong>
            </td>
          </tr>
        </tfoot>
      </table>
      <div className="timesheet-sign">
        <span>Datum / Unterschrift Arbeitnehmer</span>
        <span>Datum / Unterschrift Arbeitgeber</span>
      </div>
    </div>
  );
}
