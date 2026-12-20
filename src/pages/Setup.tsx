import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Card, CardHead, Field, Segmented } from '../components/ui';
import { GoogleIcon, Icon } from '../components/Icon';
import { buildCsv, csvFileName, downloadText } from '../lib/csv';
import { todayISO } from '../lib/dates';
import { centsToInput, formatEuro, parseEuroToCents } from '../lib/format';
import type { ThemeMode } from '../lib/types';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function Setup() {
  const {
    settings,
    entries,
    updateSettings,
    showToast,
    connectGoogle,
    disconnectGoogle,
    googleConnected,
    googleError,
    syncAll,
    syncBusy,
    pendingSyncCount,
    importBackup,
    resetEntries,
  } = useApp();

  const [standard, setStandard] = useState(centsToInput(settings.standardRateCents));
  const [special, setSpecial] = useState(centsToInput(settings.specialRateCents));
  const [limit, setLimit] = useState(centsToInput(settings.monthlyLimitCents));
  const [weekly, setWeekly] = useState(settings.weeklyHours > 0 ? String(settings.weeklyHours) : '');
  const [clientId, setClientId] = useState(settings.googleClientId);
  const [calendarId, setCalendarId] = useState(settings.calendarId);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setStandard(centsToInput(settings.standardRateCents));
    setSpecial(centsToInput(settings.specialRateCents));
    setLimit(centsToInput(settings.monthlyLimitCents));
    setWeekly(settings.weeklyHours > 0 ? String(settings.weeklyHours) : '');
    setClientId(settings.googleClientId);
    setCalendarId(settings.calendarId);
  }, [
    settings.standardRateCents,
    settings.specialRateCents,
    settings.monthlyLimitCents,
    settings.weeklyHours,
    settings.googleClientId,
    settings.calendarId,
  ]);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isStandalone =
    typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches;
  const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);

  async function handleSaveSettings() {
    const standardCents = parseEuroToCents(standard);
    const specialCents = parseEuroToCents(special);
    const limitCents = parseEuroToCents(limit);
    if (standardCents === null || specialCents === null || limitCents === null) {
      showToast('Bitte gültige Beträge eintragen.', 'error');
      return;
    }
    if (limitCents <= 0) {
      showToast('Die Monatsgrenze muss größer als 0 sein.', 'error');
      return;
    }
    const weeklyNumber = Number(weekly.replace(',', '.'));
    await updateSettings({
      standardRateCents: standardCents,
      specialRateCents: specialCents,
      monthlyLimitCents: limitCents,
      weeklyHours: Number.isFinite(weeklyNumber) && weeklyNumber > 0 ? weeklyNumber : 0,
    });
    showToast('Einstellungen gespeichert', 'success');
  }

  async function handleSaveGoogle() {
    await updateSettings({
      googleClientId: clientId.trim(),
      calendarId: calendarId.trim() || 'primary',
    });
    showToast('Google-Einstellungen gespeichert', 'success');
  }

  async function handleConnect() {
    const id = clientId.trim();
    if (!id) {
      showToast('Bitte zuerst die Google-Client-ID eintragen.', 'error');
      return;
    }
    await updateSettings({
      googleClientId: id,
      calendarId: calendarId.trim() || 'primary',
    });
    await connectGoogle();
  }

  async function handleCopyOrigin() {
    try {
      await navigator.clipboard.writeText(origin);
      showToast('Origin kopiert', 'success');
    } catch {
      showToast('Kopieren nicht möglich — bitte markieren.', 'error');
    }
  }

  function handleExportJson() {
    const payload = {
      app: 'stundenklar',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      entries,
    };
    downloadText(
      `stundenklar-backup-${todayISO()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
    );
    showToast('Backup heruntergeladen', 'success');
  }

  async function handleImport(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      await importBackup(text);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Import fehlgeschlagen.';
      showToast(message, 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleReset() {
    if (
      !window.confirm(
        'Wirklich alle Einträge löschen? Das lässt sich nicht rückgängig machen. Ein JSON-Backup vorher wäre sinnvoll.',
      )
    ) {
      return;
    }
    await resetEntries();
  }

  async function handleInstall() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') showToast('App wird installiert', 'success');
    setInstallPrompt(null);
  }

  return (
    <div className="page">
      <Card>
        <CardHead title="Lohn & Monatsgrenze" sub="Alle Berechnungen passen sich sofort an." />
        <div className="grid-2">
          <Field label="Standardsatz (€/h)" htmlFor="setting-standard">
            <input
              id="setting-standard"
              className="input input--mono"
              type="text"
              inputMode="decimal"
              value={standard}
              onChange={(event) => setStandard(event.target.value)}
            />
          </Field>
          <Field label="Sondersatz (€/h)" htmlFor="setting-special">
            <input
              id="setting-special"
              className="input input--mono"
              type="text"
              inputMode="decimal"
              value={special}
              onChange={(event) => setSpecial(event.target.value)}
            />
          </Field>
        </div>

        <Field
          label="Monatliche Verdienstgrenze (€)"
          htmlFor="setting-limit"
          hint="Minijob-Grenze 2026: 603 €. Ab 2027: 620 €."
        >
          <input
            id="setting-limit"
            className="input input--mono"
            type="text"
            inputMode="decimal"
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
        </Field>
        <div className="btn-row">
          <Button variant="quiet" onClick={() => setLimit('603,00')}>
            603 € (2026)
          </Button>
          <Button variant="quiet" onClick={() => setLimit('620,00')}>
            620 € (2027)
          </Button>
        </div>

        <Field label="Vereinbarte Stunden pro Woche (optional)" htmlFor="setting-weekly">
          <input
            id="setting-weekly"
            className="input input--mono"
            type="text"
            inputMode="decimal"
            placeholder="z. B. 10"
            value={weekly}
            onChange={(event) => setWeekly(event.target.value)}
          />
        </Field>

        <Field label="Rundung der Arbeitszeit">
          <Segmented<number>
            ariaLabel="Rundung der Arbeitszeit"
            value={settings.rounding}
            onChange={(value) => updateSettings({ rounding: value as 0 | 5 | 15 })}
            options={[
              { value: 0, label: 'Keine' },
              { value: 5, label: '5 Min.' },
              { value: 15, label: '15 Min.' },
            ]}
          />
        </Field>

        <Field label="Darstellung">
          <Segmented<ThemeMode>
            ariaLabel="Darstellung"
            value={settings.theme}
            onChange={(value) => updateSettings({ theme: value })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Hell' },
              { value: 'dark', label: 'Dunkel' },
            ]}
          />
        </Field>

        <Button className="btn--full" onClick={handleSaveSettings} icon={<Icon name="check" size={18} />}>
          Einstellungen speichern
        </Button>
      </Card>

      <Card>
        <CardHead
          title="Google Kalender"
          sub="Jeder Eintrag wird als Termin gespiegelt."
          right={
            <Badge tone={googleConnected ? 'success' : googleError ? 'error' : 'neutral'}>
              {googleConnected ? 'Verbunden' : googleError ? 'Fehler' : 'Nicht verbunden'}
            </Badge>
          }
        />

        <Field
          label="OAuth-Client-ID"
          htmlFor="setting-client-id"
          hint="Öffentlich — kein Secret nötig. Wird nur lokal gespeichert."
        >
          <input
            id="setting-client-id"
            className="input input--mono"
            type="text"
            placeholder="1234567890-abc.apps.googleusercontent.com"
            autoComplete="off"
            spellCheck={false}
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
          />
        </Field>

        <Field
          label="Zielkalender"
          htmlFor="setting-calendar"
          hint="„primary“ ist dein Hauptkalender. Für einen eigenen Kalender die Kalender-ID aus Google Kalender → Einstellungen einfügen."
        >
          <input
            id="setting-calendar"
            className="input input--mono"
            type="text"
            placeholder="primary"
            autoComplete="off"
            spellCheck={false}
            value={calendarId}
            onChange={(event) => setCalendarId(event.target.value)}
          />
        </Field>

        <div className="switch-row">
          <div>
            <p className="card-title" style={{ fontSize: 15 }}>
              Automatisch synchronisieren
            </p>
            <p className="card-sub">Neue und geänderte Schichten direkt übertragen.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoSync}
            aria-label="Automatisch synchronisieren"
            className="switch"
            onClick={() => updateSettings({ autoSync: !settings.autoSync })}
          />
        </div>

        {googleError ? (
          <div className="alert alert--error" role="status">
            <Icon name="error" size={20} className="alert-icon" />
            <div>
              <p className="alert-title">Verbindung fehlgeschlagen</p>
              <div className="alert-body">{googleError}</div>
            </div>
          </div>
        ) : null}

        <div className="btn-row">
          <Button
            onClick={handleConnect}
            disabled={syncBusy}
            icon={<GoogleIcon size={18} />}
            className="btn--full"
          >
            {googleConnected ? 'Neu verbinden' : 'Mit Google verbinden'}
          </Button>
        </div>
        <div className="btn-row">
          <Button variant="secondary" onClick={handleSaveGoogle} disabled={syncBusy}>
            Speichern
          </Button>
          <Button
            variant="secondary"
            onClick={() => syncAll({ includeMissing: true })}
            disabled={syncBusy || !settings.googleClientId}
            icon={<Icon name="refresh" size={16} />}
          >
            {syncBusy ? 'Gleiche ab…' : 'Alle übertragen'}
          </Button>
        </div>
        {pendingSyncCount > 0 ? (
          <p className="tiny muted">
            {pendingSyncCount} Termin{pendingSyncCount === 1 ? '' : 'e'} ausstehend.
          </p>
        ) : null}
        {googleConnected ? (
          <Button variant="ghost" onClick={disconnectGoogle}>
            Google-Verbindung trennen
          </Button>
        ) : null}

        <div style={{ borderTop: '1px solid var(--outline-variant)', paddingTop: 12 }}>
          <p className="card-title" style={{ fontSize: 15, marginBottom: 8 }}>
            Client-ID einrichten
          </p>
          <ol className="setup-steps">
            <li className="setup-step">
              <span>
                <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">
                  Google-Cloud-Projekt
                </a>{' '}
                anlegen (z. B. „Stundenklar“).
              </span>
            </li>
            <li className="setup-step">
              <span>
                In der Bibliothek die{' '}
                <a
                  href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com"
                  target="_blank"
                  rel="noreferrer"
                >
                  Google Calendar API
                </a>{' '}
                aktivieren.
              </span>
            </li>
            <li className="setup-step">
              <span>
                OAuth-Consent-Screen: <strong>Extern</strong>, Status <strong>Testing</strong>, deine
                Google-Adresse als Testnutzer eintragen.
              </span>
            </li>
            <li className="setup-step">
              <span>
                Anmeldedaten → <strong>OAuth-Client-ID</strong> → <strong>Webanwendung</strong>. Als
                autorisierte JavaScript-Origin diese Adresse eintragen:
              </span>
            </li>
          </ol>
          <div className="origin-box">
            <span>{origin}</span>
            <button type="button" className="icon-btn icon-btn--tiny" aria-label="Origin kopieren" onClick={handleCopyOrigin}>
              <Icon name="copy" size={15} />
            </button>
          </div>
          <p className="field-hint" style={{ marginTop: 6 }}>
            Für die lokale Entwicklung zusätzlich <span className="mono">http://localhost:5173</span>{' '}
            eintragen. Client-ID kopieren und oben einfügen.
          </p>
        </div>
      </Card>

      <Card>
        <CardHead title="Datensicherung" sub="Alle Daten liegen lokal in diesem Browser." />
        <div className="backup-grid">
          <Button variant="secondary" icon={<Icon name="download" size={18} />} onClick={handleExportJson}>
            JSON-Backup
          </Button>
          <label className="btn btn--secondary file-label">
            <Icon name="upload" size={18} />
            Importieren
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => handleImport(event.target.files?.[0])}
            />
          </label>
        </div>
        <Button
          variant="secondary"
          className="btn--full"
          icon={<Icon name="file" size={18} />}
          onClick={() => {
            const sorted = [...entries].sort((a, b) =>
              `${a.date}T${a.start}`.localeCompare(`${b.date}T${b.start}`),
            );
            downloadText(csvFileName('all'), buildCsv(sorted, settings.rounding), 'text/csv;charset=utf-8');
          }}
        >
          Alle Einträge als CSV
        </Button>
        <Button variant="ghost" onClick={handleReset} style={{ color: 'var(--error)' }}>
          Alle Einträge zurücksetzen
        </Button>
      </Card>

      <Card tone="low">
        <CardHead
          title="App installieren"
          sub={isStandalone ? 'Läuft bereits als installierte App.' : 'Zum Home-Bildschirm hinzufügen.'}
          right={<Badge tone="accent">{entries.length} Einträge</Badge>}
        />
        {installPrompt ? (
          <Button className="btn--full" onClick={handleInstall} icon={<Icon name="download" size={18} />}>
            Jetzt installieren
          </Button>
        ) : isIos ? (
          <p className="tiny muted">
            In Safari unten auf <strong>Teilen</strong> tippen und <strong>„Zum Home-Bildschirm“</strong>{' '}
            wählen. Die App startet dann ohne Browser-Leiste.
          </p>
        ) : isStandalone ? (
          <p className="tiny muted">Du bist im App-Modus — alles bereit.</p>
        ) : (
          <p className="tiny muted">
            Im Browser-Menü <strong>„App installieren“</strong> bzw. <strong>„Zum Startbildschirm“</strong>{' '}
            wählen. Auf dem iPhone geht das nur über Safari.
          </p>
        )}
        <p className="tiny muted">
          Stundenklar 1.0 · {formatEuro(settings.standardRateCents)}/Std. Standard ·{' '}
          {formatEuro(settings.monthlyLimitCents)} Monatsgrenze
        </p>
      </Card>
    </div>
  );
}
