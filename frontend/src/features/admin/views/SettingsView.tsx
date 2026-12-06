'use client';

// Two independent panels: maintenance switches, and the Binance Pay receiving account with its read-only key.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { adminApi, type BinanceConfig, type Maintenance } from '@/lib/adminApi';
import { isAbort } from '@/lib/http';
import { inputRules } from '@/lib/inputRules';
import { notifySuccess } from '@/lib/notify';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button } from '@/ui/Button';
import { useConfirm } from '@/ui/Confirm';
import { Field, controlMono } from '@/ui/Field';
import { Banner, Skeleton, StatusPill } from '@/ui/Feedback';
import { useOperator } from '../OperatorContext';
import { VIEWS } from '../views';
import shared from '../operator.module.css';
import styles from './settings.module.css';

const VIEW = VIEWS.find((view) => view.key === 'settings')!;

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const when = (value: string) => dateTime.format(new Date(value));

type Notice = { tone: 'ok' | 'bad'; text: string } | null;

/** A labelled on/off switch built on a real checkbox. The state is written out, so colour is never the only cue. */
function Toggle({
  id, title, description, checked, onLabel, offLabel, onTone = 'warn', disabled, onChange,
}: {
  id: string;
  title: string;
  description: ReactNode;
  checked: boolean;
  onLabel: string;
  offLabel: string;
  /** How the "on" state reads: a pause is a warning, a working feature is fine. */
  onTone?: 'warn' | 'ok';
  disabled?: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <label className={styles.toggle} htmlFor={id} data-disabled={disabled || undefined}>
      <span className={styles.toggleText}>
        <span className={styles.toggleHead}>
          <span id={`${id}-title`} className={styles.toggleTitle}>{title}</span>
          <StatusPill tone={checked ? onTone : onTone === 'ok' ? 'neutral' : 'ok'}>{checked ? onLabel : offLabel}</StatusPill>
        </span>
        <span id={`${id}-description`} className={styles.toggleDescription}>{description}</span>
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className={styles.switch}
        checked={checked}
        disabled={disabled}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

function PanelSkeleton({ label, toggles, fields }: { label: string; toggles: number; fields: number }) {
  return (
    <div className={styles.skeleton} role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: toggles }, (_, index) => <Skeleton key={`t${index}`} height={60} />)}
      {Array.from({ length: fields }, (_, index) => (
        <div key={`f${index}`} className={styles.skeletonField}>
          <Skeleton width={140} height={12} />
          <Skeleton height={40} />
        </div>
      ))}
      <div className={styles.footer}>
        <Skeleton width={220} height={12} />
        <Skeleton width={150} height={40} />
      </div>
    </div>
  );
}

function MaintenancePanel() {
  const { failure, changed } = useOperator();
  const confirm = useConfirm();
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState<Maintenance | null>(null);
  const [draft, setDraft] = useState<Maintenance | null>(null);
  const [loadError, setLoadError] = useState<{ attempt: number; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminApi.settings.maintenance({ signal: controller.signal })
      .then((settings) => {
        setSaved(settings);
        setDraft(settings);
      })
      .catch((error) => {
        if (!isAbort(error)) setLoadError({ attempt, message: failure(error, 'Maintenance settings could not be loaded.') });
      });
    return () => controller.abort();
  }, [attempt, failure]);

  const failed = loadError?.attempt === attempt ? loadError.message : null;
  const dirty = Boolean(saved && draft && (
    saved.rechargeMaintenance !== draft.rechargeMaintenance || saved.websiteMaintenance !== draft.websiteMaintenance
  ));
  const active = Boolean(saved && (saved.rechargeMaintenance || saved.websiteMaintenance));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!saved || !draft || !dirty) return;
    if (draft.websiteMaintenance && !saved.websiteMaintenance) {
      const confirmed = await confirm({
        title: 'Close the website to customers?',
        message: 'Every public and customer page will show the maintenance page until you turn this off again. This console stays available.',
        confirmLabel: 'Turn on website maintenance',
        danger: true,
      });
      if (!confirmed) return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const result = await adminApi.settings.saveMaintenance({
        rechargeMaintenance: draft.rechargeMaintenance,
        websiteMaintenance: draft.websiteMaintenance,
      });
      setSaved(result);
      setDraft(result);
      setNotice({ tone: 'ok', text: 'Maintenance settings updated.' });
      notifySuccess('Maintenance settings updated.');
      changed();
    } catch (error) {
      setNotice({ tone: 'bad', text: failure(error, 'Maintenance settings could not be saved. Try again.') });
    } finally {
      setSaving(false);
    }
  }

  const summary = !saved ? null : dirty
    ? <StatusPill tone="info">Unsaved changes</StatusPill>
    : active
      ? <StatusPill tone="warn">Maintenance active</StatusPill>
      : <StatusPill tone="ok">All systems available</StatusPill>;

  return (
    <Panel
      id="maintenance"
      title="Maintenance"
      note="Pause customer access. Operator actions already in progress are not interrupted."
      actions={summary}
    >
      {failed ? (
        <Banner tone="bad" action={<Button size="sm" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>}>{failed}</Banner>
      ) : !draft || !saved ? (
        <PanelSkeleton label="Loading maintenance settings" toggles={2} fields={0} />
      ) : (
        <form className={shared.form} onSubmit={(event) => void save(event)}>
          {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
          <div className={styles.toggles}>
            <Toggle
              id="maintenance-recharge"
              title="Recharge maintenance"
              description="Stops new Binance traffic purchases and recharge code redemptions. Operator actions keep working."
              checked={draft.rechargeMaintenance}
              onLabel="Paused"
              offLabel="Available"
              disabled={saving}
              onChange={(checked) => setDraft({ ...draft, rechargeMaintenance: checked })}
            />
            <Toggle
              id="maintenance-website"
              title="Full website maintenance"
              description="Sends every public and customer page to the maintenance page. This console stays available."
              checked={draft.websiteMaintenance}
              onLabel="Paused"
              offLabel="Available"
              disabled={saving}
              onChange={(checked) => setDraft({ ...draft, websiteMaintenance: checked })}
            />
          </div>
          <div className={styles.footer}>
            <p className={shared.muted}>
              {saved.updatedAt ? `Last changed ${when(saved.updatedAt)}` : 'No maintenance changes recorded yet.'}
            </p>
            <Button type="submit" tone="primary" disabled={!dirty} busy={saving} busyText="Saving changes">Save changes</Button>
          </div>
        </form>
      )}
    </Panel>
  );
}

function BinancePanel() {
  const { failure, changed } = useOperator();
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState<BinanceConfig | null>(null);
  const [loadError, setLoadError] = useState<{ attempt: number; message: string } | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [payId, setPayId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [clearCredentials, setClearCredentials] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminApi.settings.binance({ signal: controller.signal })
      .then((settings) => {
        setSaved(settings);
        setEnabled(settings.enabled);
        setPayId(settings.payId);
      })
      .catch((error) => {
        if (!isAbort(error)) setLoadError({ attempt, message: failure(error, 'Binance Pay settings could not be loaded.') });
      });
    return () => controller.abort();
  }, [attempt, failure]);

  const failed = loadError?.attempt === attempt ? loadError.message : null;

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const key = apiKey.trim();
      const secret = apiSecret.trim();
      const result = await adminApi.settings.saveBinance({
        enabled,
        payId: payId.trim(),
        ...(key ? { apiKey: key } : {}),
        ...(secret ? { apiSecret: secret } : {}),
        clearCredentials,
      });
      setSaved(result);
      setEnabled(result.enabled);
      setPayId(result.payId);
      setApiKey('');
      setApiSecret('');
      setClearCredentials(false);
      const text = clearCredentials
        ? 'Binance Pay settings saved; the stored API credentials were removed.'
        : 'Binance Pay settings saved; the API key was checked and is read-only.';
      setNotice({ tone: 'ok', text });
      notifySuccess(text);
      changed();
    } catch (error) {
      setNotice({ tone: 'bad', text: failure(error, 'Binance Pay settings could not be saved. Check the values and try again.') });
    } finally {
      setSaving(false);
    }
  }

  const keyPlaceholder = (what: string) => (saved?.apiCredentialsConfigured ? 'Stored. Leave blank to keep the current one' : `Paste the read-only ${what}`);
  const lock = saving || clearCredentials;

  return (
    <Panel
      id="binance"
      title="Binance Pay"
      note="The receiving Pay ID and the read-only API key used to match exact USDT payments."
      actions={saved ? <StatusPill tone={saved.enabled ? 'ok' : 'neutral'}>{saved.enabled ? 'Checkout on' : 'Checkout off'}</StatusPill> : null}
    >
      {failed ? (
        <Banner tone="bad" action={<Button size="sm" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>}>{failed}</Banner>
      ) : !saved ? (
        <PanelSkeleton label="Loading Binance Pay settings" toggles={1} fields={3} />
      ) : (
        <form className={shared.form} onSubmit={(event) => void save(event)}>
          {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
          <dl className={shared.facts}>
            <div><dt>API credentials</dt><dd>{saved.apiCredentialsConfigured ? 'Stored' : 'Not stored'}</dd></div>
            <div><dt>Last saved</dt><dd>{saved.updatedAt ? when(saved.updatedAt) : 'Never'}</dd></div>
          </dl>
          <Toggle
            id="binance-enabled"
            title="Binance Pay checkout"
            description="Customers can buy traffic with Binance Pay only while a Pay ID and a checked read-only key are stored."
            checked={enabled}
            onLabel="On"
            onTone="ok"
            offLabel="Off"
            disabled={saving}
            onChange={setEnabled}
          />
          <Field label="Pay ID" htmlFor="binance-pay-id" hint={{ id: 'binance-pay-id-hint', text: inputRules.binancePayId.hint }}>
            <input
              id="binance-pay-id"
              className={controlMono}
              value={payId}
              pattern={String.raw`\S{1,128}`}
              maxLength={inputRules.binancePayId.maxLength}
              autoComplete="off"
              spellCheck={false}
              placeholder="Recipient Pay ID"
              aria-describedby="binance-pay-id-hint"
              disabled={saving}
              onChange={(event) => setPayId(event.target.value)}
            />
          </Field>
          <div className={shared.pair}>
            <Field label="API key" htmlFor="binance-api-key" hint={{ id: 'binance-api-key-hint', text: inputRules.binanceCredential.hint }}>
              <input
                id="binance-api-key"
                type="password"
                className={controlMono}
                value={apiKey}
                maxLength={inputRules.binanceCredential.maxLength}
                autoComplete="new-password"
                spellCheck={false}
                placeholder={keyPlaceholder('API key')}
                aria-describedby="binance-api-key-hint"
                disabled={lock}
                onChange={(event) => setApiKey(event.target.value)}
              />
            </Field>
            <Field label="API secret" htmlFor="binance-api-secret" hint={{ id: 'binance-api-secret-hint', text: inputRules.binanceCredential.hint }}>
              <input
                id="binance-api-secret"
                type="password"
                className={controlMono}
                value={apiSecret}
                maxLength={inputRules.binanceCredential.maxLength}
                autoComplete="new-password"
                spellCheck={false}
                placeholder={keyPlaceholder('API secret')}
                aria-describedby="binance-api-secret-hint"
                disabled={lock}
                onChange={(event) => setApiSecret(event.target.value)}
              />
            </Field>
          </div>
          <label className={styles.check} data-disabled={!saved.apiCredentialsConfigured || saving || undefined}>
            <input
              type="checkbox"
              checked={clearCredentials}
              disabled={!saved.apiCredentialsConfigured || saving}
              aria-describedby="binance-clear-note"
              onChange={(event) => {
                setClearCredentials(event.target.checked);
                if (event.target.checked) {
                  setEnabled(false);
                  setApiKey('');
                  setApiSecret('');
                }
              }}
            />
            <span>
              Remove stored API credentials
              <span id="binance-clear-note" className={styles.checkNote}>
                {saved.apiCredentialsConfigured ? 'Also turns checkout off.' : 'No credentials are stored.'}
              </span>
            </span>
          </label>
          <div className={styles.footer}>
            <p className={shared.muted}>
              Use a read-only key and never allow withdrawals. Settings cannot change while a customer payment is open.
            </p>
            <Button type="submit" tone="primary" busy={saving} busyText="Validating and saving">Save Binance Pay settings</Button>
          </div>
        </form>
      )}
    </Panel>
  );
}

export function SettingsView() {
  return (
    <PageFrame title={VIEW.title} lede={VIEW.lede}>
      <div className={shared.stack}>
        <MaintenancePanel />
        <BinancePanel />
      </div>
    </PageFrame>
  );
}
