import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../store/AppStore';
import { Button, Field, Sheet } from '../components/ui';
import { Icon } from '../components/Icon';
import { durationMinutes } from '../lib/calc';
import { todayISO } from '../lib/dates';
import { centsToInput, formatDuration, formatEuro, parseEuroToCents } from '../lib/format';
import type { RateKind, WorkEntry } from '../lib/types';

export function EntryForm({
  open,
  entry,
  onClose,
}: {
  open: boolean;
  entry?: WorkEntry;
  onClose: () => void;
}) {
  const { settings, saveEntry, deleteEntry, showToast } = useApp();

  const [date, setDate] = useState(todayISO());
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('13:30');
  const [pause, setPause] = useState('0');
  const [rateKind, setRateKind] = useState<RateKind>('standard');
  const [rateInput, setRateInput] = useState(centsToInput(settings.standardRateCents));
  const [tipsInput, setTipsInput] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setBusy(false);
    if (entry) {
      setDate(entry.date);
      setStart(entry.start);
      setEnd(entry.end);
      setPause(String(entry.breakMin));
      setRateKind(entry.rateKind);
      setRateInput(centsToInput(entry.rateCents));
      setTipsInput(entry.tipsCents > 0 ? centsToInput(entry.tipsCents) : '');
      setNote(entry.note);
    } else {
      setDate(todayISO());
      setStart('09:00');
      setEnd('13:30');
      setPause('0');
      setRateKind('standard');
      setRateInput(centsToInput(settings.standardRateCents));
      setTipsInput('');
      setNote('');
    }
    // Absichtlich nur beim Öffnen/Wechsel des Eintrags zurücksetzen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entry]);

  const breakMin = Math.max(0, Math.round(Number(pause) || 0));
  const rateCents = parseEuroToCents(rateInput) ?? 0;
  const tipsCents = parseEuroToCents(tipsInput) ?? 0;
  const minutes = durationMinutes(start, end, breakMin, settings.rounding);
  const wageCents = Math.round((minutes / 60) * rateCents);
  const totalCents = wageCents + tipsCents;

  function chooseRate(kind: RateKind) {
    setRateKind(kind);
    setRateInput(centsToInput(kind === 'special' ? settings.specialRateCents : settings.standardRateCents));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!date || !start || !end) {
      setError('Bitte Datum, Beginn und Ende ausfüllen.');
      return;
    }
    if (minutes <= 0) {
      setError('Die Arbeitszeit muss größer als 0 sein.');
      return;
    }
    if (rateCents <= 0) {
      setError('Bitte einen gültigen Stundensatz eintragen.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveEntry({
        id: entry?.id,
        date,
        start,
        end,
        breakMin,
        rateCents,
        rateKind,
        tipsCents,
        note,
      });
      showToast(entry ? 'Eintrag aktualisiert' : 'Eintrag gespeichert', 'success');
      onClose();
    } catch (saveError) {
      console.error(saveError);
      setError('Der Eintrag konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!entry) return;
    if (!window.confirm('Diesen Eintrag löschen? Der Kalendertermin wird ebenfalls entfernt.')) return;
    setBusy(true);
    try {
      await deleteEntry(entry.id);
      showToast('Eintrag gelöscht');
      onClose();
    } catch (deleteError) {
      console.error(deleteError);
      showToast('Eintrag konnte nicht gelöscht werden.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={entry ? 'Schicht bearbeiten' : 'Schicht eintragen'}
      footer={
        <>
          <Button
            type="submit"
            form="entry-form"
            className="btn--full"
            disabled={busy}
            icon={<Icon name="check" size={18} />}
          >
            {busy ? 'Speichert…' : 'Eintrag speichern'}
          </Button>
          {entry ? (
            <Button
              variant="secondary"
              className="btn--full"
              onClick={handleDelete}
              disabled={busy}
              style={{ borderColor: 'var(--error)', color: 'var(--error)' }}
              icon={<Icon name="trash" size={18} />}
            >
              Eintrag löschen
            </Button>
          ) : null}
        </>
      }
    >
      <form id="entry-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field label="Datum" htmlFor="entry-date">
          <input
            id="entry-date"
            className="input input--mono"
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>

        <div className="grid-2">
          <Field label="Beginn" htmlFor="entry-start">
            <input
              id="entry-start"
              className="input input--mono"
              type="time"
              required
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </Field>
          <Field label="Ende" htmlFor="entry-end">
            <input
              id="entry-end"
              className="input input--mono"
              type="time"
              required
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </Field>
        </div>

        <div className="grid-2">
          <Field label="Pause (Min.)" htmlFor="entry-pause">
            <input
              id="entry-pause"
              className="input input--mono"
              type="number"
              min={0}
              step={5}
              inputMode="numeric"
              value={pause}
              onChange={(event) => setPause(event.target.value)}
            />
          </Field>
          <Field label="Trinkgeld (€)" htmlFor="entry-tips">
            <input
              id="entry-tips"
              className="input input--mono"
              type="text"
              inputMode="decimal"
              placeholder="0,00"
              value={tipsInput}
              onChange={(event) => setTipsInput(event.target.value)}
            />
          </Field>
        </div>

        <Field
          label="Stundensatz"
          htmlFor="entry-rate"
          hint="Eigener Satz in Euro pro Stunde — die beiden Buttons setzen ihn."
        >
          <div className="rate-row" style={{ marginBottom: 6 }}>
            <button
              type="button"
              className={`rate-chip ${rateKind === 'standard' ? 'is-active' : ''}`.trim()}
              onClick={() => chooseRate('standard')}
            >
              <strong>{formatEuro(settings.standardRateCents)}</strong>
              <span>Standard</span>
            </button>
            <button
              type="button"
              className={`rate-chip ${rateKind === 'special' ? 'is-active' : ''}`.trim()}
              onClick={() => chooseRate('special')}
            >
              <strong>{formatEuro(settings.specialRateCents)}</strong>
              <span>Kirmes &amp; Co.</span>
            </button>
          </div>
          <input
            id="entry-rate"
            className="input input--mono"
            type="text"
            inputMode="decimal"
            value={rateInput}
            onChange={(event) => setRateInput(event.target.value)}
          />
        </Field>

        <Field label="Notiz (optional)" htmlFor="entry-note">
          <input
            id="entry-note"
            className="input"
            type="text"
            placeholder="z. B. Optimahl, Kirmes, Spätschicht"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>

        <div className="calc-preview">
          <div className="preview-line">
            <span>Arbeitszeit</span>
            <span className="mono">{formatDuration(minutes)}</span>
          </div>
          <div className="preview-line">
            <span>Lohn</span>
            <span className="mono">{formatEuro(wageCents)}</span>
          </div>
          <div className="preview-line">
            <span>Trinkgeld</span>
            <span className="mono">{formatEuro(tipsCents)}</span>
          </div>
          <div className="preview-line preview-total">
            <span>Summe</span>
            <span className="mono">{formatEuro(totalCents)}</span>
          </div>
        </div>

        {error ? <p className="form-error">{error}</p> : null}
      </form>
    </Sheet>
  );
}
