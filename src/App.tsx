import { useEffect, useState } from 'react';
import { useApp } from './store/AppStore';
import { Dashboard } from './pages/Dashboard';
import { History } from './pages/History';
import { Setup } from './pages/Setup';
import { EntryForm } from './pages/EntryForm';
import { Icon } from './components/Icon';
import { IconButton, Toast } from './components/ui';
import { monthShortName } from './lib/format';
import type { WorkEntry } from './lib/types';

type Tab = 'erfassen' | 'verlauf' | 'setup';

const TABS: { id: Tab; label: string }[] = [
  { id: 'erfassen', label: 'Erfassen' },
  { id: 'verlauf', label: 'Verlauf' },
  { id: 'setup', label: 'Setup' },
];

export default function App() {
  const { ready, toast, updateSettings, pendingSyncCount, syncAll } = useApp();
  const [tab, setTab] = useState<Tab>('erfassen');
  const [editor, setEditor] = useState<{ entry?: WorkEntry } | null>(null);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setDark(document.documentElement.dataset.theme === 'dark');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  const now = new Date();

  if (!ready) {
    return (
      <div className="app">
        <div className="splash">
          <div className="brand-mark brand-mark--large">
            <Icon name="clock" size={28} />
          </div>
          <p className="brand-title">Stundenklar</p>
          <p className="brand-sub">Daten werden geladen …</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">
            <Icon name="clock" size={20} />
          </div>
          <div className="brand-text">
            <p className="brand-title">Stundenklar</p>
            <p className="brand-sub">
              Minijob · {monthShortName(now.getMonth())} {now.getFullYear()}
            </p>
          </div>
        </div>

        <div className="header-actions">
          {pendingSyncCount > 0 ? (
            <button
              type="button"
              className="icon-btn icon-btn--small"
              aria-label={`${pendingSyncCount} Termine mit Google abgleichen`}
              title="Kalender abgleichen"
              onClick={() => syncAll()}
            >
              <Icon name="cloud-off" size={18} />
            </button>
          ) : null}
          <IconButton
            label={dark ? 'Zum hellen Modus' : 'Zum dunklen Modus'}
            name={dark ? 'sun' : 'moon'}
            onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })}
          />
        </div>
      </header>

      <nav className="tabs-wrap" aria-label="Hauptnavigation">
        <div className="tabs" role="tablist" aria-label="Bereiche">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`tab ${tab === item.id ? 'is-active' : ''}`.trim()}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      <main className="main">
        {tab === 'erfassen' ? <Dashboard onNewEntry={() => setEditor({})} /> : null}
        {tab === 'verlauf' ? (
          <History
            onNewEntry={() => setEditor({})}
            onEdit={(entry) => setEditor({ entry })}
          />
        ) : null}
        {tab === 'setup' ? <Setup /> : null}
      </main>

      <EntryForm
        open={Boolean(editor)}
        entry={editor?.entry}
        onClose={() => setEditor(null)}
      />

      <Toast toast={toast} />
    </div>
  );
}
