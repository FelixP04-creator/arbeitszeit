import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../store/AppStore';
import { Alert, Badge, Button, Card, CardHead, Field, IconButton, Progress } from '../components/ui';
import { Icon } from '../components/Icon';
import {
  entriesForMonth,
  entriesForToday,
  entriesForWeek,
  entriesForYear,
  projectMonthCents,
  summarize,
} from '../lib/calc';
import { daysInMonth, monthKey, todayISO } from '../lib/dates';
import {
  formatEuro,
  formatHours,
  formatMonth,
  formatTimer,
  monthShortName,
  timeOfDay,
} from '../lib/format';

function shiftMonth(key: string, delta: number): string {
  const [year, month] = key.split('-').map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function Dashboard({ onNewEntry }: { onNewEntry: () => void }) {
  const {
    entries,
    settings,
    timer,
    startTimer,
    updateTimer,
    stopTimer,
    cancelTimer,
    syncAll,
    syncBusy,
    pendingSyncCount,
    showToast,
  } = useApp();

  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [now, setNow] = useState(() => Date.now());
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    if (!timer) return;
    const handle = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(handle);
  }, [timer]);

  const today = todayISO();
  const monthEntries = useMemo(() => entriesForMonth(entries, month), [entries, month]);
  const monthTotals = useMemo(() => summarize(monthEntries, settings.rounding), [monthEntries, settings.rounding]);
  const todayTotals = useMemo(
    () => summarize(entriesForToday(entries, today), settings.rounding),
    [entries, settings.rounding, today],
  );
  const weekTotals = useMemo(() => summarize(entriesForWeek(entries), settings.rounding), [entries, settings.rounding]);
  const yearTotals = useMemo(
    () => summarize(entriesForYear(entries, new Date().getFullYear()), settings.rounding),
    [entries, settings.rounding],
  );
  const overallTotals = useMemo(() => summarize(entries, settings.rounding), [entries, settings.rounding]);

  const limit = settings.monthlyLimitCents;
  const monthWage = monthTotals.wageCents;
  const percent = limit > 0 ? (monthWage / limit) * 100 : 0;
  const remainingCents = Math.max(0, limit - monthWage);
  const averageRate = monthTotals.minutes > 0 ? monthWage / (monthTotals.minutes / 60) : settings.standardRateCents;
  const remainingHours = averageRate > 0 ? (remainingCents / averageRate) * 60 : 0;

  const isCurrentMonth = month === monthKey(new Date());
  const currentDay = new Date().getDate();
  const monthLength = daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1);
  const projection = isCurrentMonth
    ? projectMonthCents(monthTotals.wageCents, currentDay, monthLength)
    : monthTotals.wageCents;

  const elapsed = timer ? Math.max(0, now - timer.startMs) : 0;
  const netMs = timer ? Math.max(0, elapsed - timer.breakMin * 60_000) : 0;
  const liveWage = timer ? Math.round((netMs / 3_600_000) * timer.rateCents) : 0;

  const tone = percent > 100 ? 'error' : percent >= 90 ? 'warning' : 'primary';

  async function handleStop() {
    setStopping(true);
    try {
      const saved = await stopTimer();
      if (saved) {
        setMonth(monthKey(new Date()));
      }
    } catch (error) {
      console.error(error);
      showToast('Schicht konnte nicht gespeichert werden.', 'error');
    } finally {
      setStopping(false);
    }
  }

  function handleDiscard() {
    if (!timer) return;
    if (window.confirm('Laufende Schicht verwerfen? Die Zeit wird nicht gespeichert.')) {
      cancelTimer();
      showToast('Schicht verworfen');
    }
  }

  return (
    <div className="page">
      <Card>
        <CardHead
          title="Zeiterfassung"
          sub={timer ? `Läuft seit ${timeOfDay(timer.startMs)} Uhr` : 'Bereit für deine nächste Schicht'}
          right={
            <Badge tone={timer ? 'success' : 'neutral'}>
              <span className={`status-dot ${timer ? 'is-live' : ''}`.trim()} />
              {timer ? 'Aktiv' : 'Inaktiv'}
            </Badge>
          }
        />

        <div className="timer-box">
          <div className="timer-side">
            <span className="label">Laufzeit</span>
            <span className="timer-value">{formatTimer(netMs)}</span>
          </div>
          <div className="timer-side timer-side--right">
            <span className="label">Lohn bisher</span>
            <span className="timer-earn">{formatEuro(liveWage)}</span>
            {timer && timer.tipsCents > 0 ? (
              <span className="tiny muted mono">+ {formatEuro(timer.tipsCents)} TG</span>
            ) : null}
          </div>
        </div>

        {timer ? (
          <>
            <div className="running-grid">
              <Field label="Pause (Min.)" htmlFor="timer-pause">
                <input
                  id="timer-pause"
                  className="input input--mono"
                  type="number"
                  min={0}
                  step={5}
                  inputMode="numeric"
                  value={timer.breakMin}
                  onChange={(event) =>
                    updateTimer({ breakMin: Math.max(0, Math.round(Number(event.target.value) || 0)) })
                  }
                />
              </Field>
              <Field label="Trinkgeld (€)" htmlFor="timer-tips">
                <input
                  id="timer-tips"
                  className="input input--mono"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={timer.tipsCents ? timer.tipsCents / 100 : ''}
                  placeholder="0,00"
                  onChange={(event) =>
                    updateTimer({
                      tipsCents: Math.max(0, Math.round((Number(event.target.value) || 0) * 100)),
                    })
                  }
                />
              </Field>
              <Field label="Stundensatz" className="span-2">
                <div className="rate-row">
                  <button
                    type="button"
                    className={`rate-chip ${timer.rateKind === 'standard' ? 'is-active' : ''}`.trim()}
                    onClick={() =>
                      updateTimer({ rateKind: 'standard', rateCents: settings.standardRateCents })
                    }
                  >
                    <strong>{formatEuro(settings.standardRateCents)}</strong>
                    <span>Standard</span>
                  </button>
                  <button
                    type="button"
                    className={`rate-chip ${timer.rateKind === 'special' ? 'is-active' : ''}`.trim()}
                    onClick={() => updateTimer({ rateKind: 'special', rateCents: settings.specialRateCents })}
                  >
                    <strong>{formatEuro(settings.specialRateCents)}</strong>
                    <span>Kirmes & Co.</span>
                  </button>
                </div>
              </Field>
              <Field label="Notiz (optional)" htmlFor="timer-note" className="span-2">
                <input
                  id="timer-note"
                  className="input"
                  type="text"
                  value={timer.note}
                  placeholder="z. B. Spätschicht, Optimahl"
                  onChange={(event) => updateTimer({ note: event.target.value })}
                />
              </Field>
            </div>
            <Button
              variant="danger"
              className="btn--full btn--big"
              icon={<Icon name="stop" size={22} />}
              onClick={handleStop}
              disabled={stopping}
            >
              {stopping ? 'Speichert…' : 'Schicht beenden'}
            </Button>
            <button type="button" className="btn btn--ghost" onClick={handleDiscard}>
              Schicht verwerfen
            </button>
          </>
        ) : (
          <>
            <Button
              variant="primary"
              className="btn--full btn--big"
              icon={<Icon name="play" size={22} />}
              onClick={() => startTimer('standard', settings.standardRateCents)}
            >
              Schicht starten
            </Button>
            <Button
              variant="secondary"
              className="btn--full"
              icon={<Icon name="edit" size={18} />}
              onClick={onNewEntry}
            >
              Schicht manuell eintragen
            </Button>
          </>
        )}
      </Card>

      <Card>
        <CardHead
          title="Monatssumme"
          sub={formatMonth(month)}
          right={
            <div className="month-nav">
              <IconButton
                name="chevron-left"
                label="Vorheriger Monat"
                className="icon-btn--small"
                onClick={() => setMonth((current) => shiftMonth(current, -1))}
              />
              <IconButton
                name="chevron-right"
                label="Nächster Monat"
                className="icon-btn--small"
                onClick={() => setMonth((current) => shiftMonth(current, 1))}
              />
            </div>
          }
        />

        <div className="hero-row">
          <div>
            <span className="hero-value">{formatEuro(monthTotals.totalCents)}</span>
            <span className="hero-sub">
              Lohn {formatEuro(monthTotals.wageCents)} · Trinkgeld {formatEuro(monthTotals.tipsCents)}
            </span>
          </div>
          <div className="hero-side">
            <span className="mono">{formatHours(monthTotals.minutes)}</span>
            <span className="hero-sub">gearbeitet</span>
          </div>
        </div>

        <div className="limit-meta">
          <span>
            von {formatEuro(limit)} Monatsgrenze <span className="muted">(Lohn)</span>
          </span>
          <Badge tone={percent > 100 ? 'error' : percent >= 90 ? 'warning' : 'success'}>
            {Math.round(percent)} %
          </Badge>
        </div>
        <Progress value={percent} tone={tone} />
        <div className="limit-meta">
          <span>{monthWage > limit ? `über Grenze: ${formatEuro(monthWage - limit)}` : `Rest: ${formatEuro(remainingCents)}`}</span>
          <span>{monthWage > limit ? 'Grenze überschritten' : `noch ${formatHours(remainingHours)}`}</span>
        </div>

        {percent > 100 ? (
          <Alert tone="error" icon="error" title="Monatsgrenze überschritten!">
            Du liegst {formatEuro(monthWage - limit)} über der Grenze von {formatEuro(limit)}.
          </Alert>
        ) : percent >= 90 ? (
          <Alert tone="warning" title="Achtung: 90 % der Grenze erreicht">
            Noch {formatEuro(remainingCents)} ({formatHours(remainingHours)}) bis zur Monatsgrenze.
          </Alert>
        ) : null}
      </Card>

      <div className="kpi-grid">
        <div className="kpi">
          <span className="kpi-label">Heute</span>
          <span className="kpi-value">{formatHours(todayTotals.minutes)}</span>
          <span className="kpi-sub">{formatEuro(todayTotals.totalCents)}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Diese Woche</span>
          <span className="kpi-value">{formatHours(weekTotals.minutes)}</span>
          <span className="kpi-sub">
            {settings.weeklyHours > 0
              ? `Ziel: ${String(settings.weeklyHours).replace('.', ',')} Std. · ${formatEuro(weekTotals.totalCents)}`
              : formatEuro(weekTotals.totalCents)}
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Hochrechnung</span>
          <span className="kpi-value">{formatEuro(projection)}</span>
          <span className="kpi-sub">{isCurrentMonth ? 'Monatsende (Lohn)' : 'Monat gesamt (Lohn)'}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Jahreslohn</span>
          <span className="kpi-value">{formatEuro(yearTotals.wageCents)}</span>
          <span className="kpi-sub">+ {formatEuro(yearTotals.tipsCents)} Trinkgeld</span>
        </div>
      </div>

      <Card className="total-card">
        <CardHead
          title="Gesamtbilanz"
          sub={
            entries.length > 0
              ? `Seit ${monthShortName(Number(entries[entries.length - 1].date.slice(5, 7)) - 1)} ${entries[entries.length - 1].date.slice(0, 4)}`
              : 'Noch keine Einträge'
          }
          right={<Badge tone="accent">{entries.length} {entries.length === 1 ? 'Eintrag' : 'Einträge'}</Badge>}
        />
        <span className="total-value">{formatEuro(overallTotals.totalCents)}</span>
        <div className="total-grid">
          <div className="total-item">
            <span className="label">Stunden gesamt</span>
            <span className="mono">{formatHours(overallTotals.minutes)}</span>
          </div>
          <div className="total-item">
            <span className="label">Lohn gesamt</span>
            <span className="mono">{formatEuro(overallTotals.wageCents)}</span>
          </div>
          <div className="total-item">
            <span className="label">Trinkgeld gesamt</span>
            <span className="mono">{formatEuro(overallTotals.tipsCents)}</span>
          </div>
          <div className="total-item">
            <span className="label">Ø pro Stunde</span>
            <span className="mono">
              {formatEuro(
                overallTotals.minutes > 0
                  ? Math.round(overallTotals.totalCents / (overallTotals.minutes / 60))
                  : 0,
              )}
            </span>
          </div>
        </div>
      </Card>

      {pendingSyncCount > 0 ? (
        <div className="sync-note">
          <span>
            {pendingSyncCount} Termin{pendingSyncCount === 1 ? '' : 'e'} warten auf Google
          </span>
          <Button variant="quiet" onClick={() => syncAll()} disabled={syncBusy}>
            <Icon name="refresh" size={16} /> Jetzt abgleichen
          </Button>
        </div>
      ) : null}

      <p className="tiny muted" style={{ textAlign: 'center' }}>
        Alle Daten bleiben auf diesem Gerät.
      </p>
    </div>
  );
}
