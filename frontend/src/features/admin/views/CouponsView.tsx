'use client';

// Coupons: discount campaigns for Binance checkout. The list shows each campaign's offer and how much of it is used;
// a campaign opens in a dialog with its availability controls and the checkouts that used it.
import { Ban, Clock, Plus, Search, Ticket, X } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { adminApi, type Coupon, type CouponStatus, type CouponTerms, type CouponUse, type Page } from '@/lib/adminApi';
import { plainWords, usdFromCents } from '@/lib/adminRules';
import { countOf } from '@/lib/format';
import { isAbort } from '@/lib/http';
import { inputRules } from '@/lib/inputRules';
import { notifySuccess } from '@/lib/notify';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button } from '@/ui/Button';
import { useConfirm } from '@/ui/Confirm';
import { Dialog } from '@/ui/Dialog';
import { Banner, EmptyState, Skeleton, StatusPill, type Tone } from '@/ui/Feedback';
import { control, controlMono, Field } from '@/ui/Field';
import { Pagination } from '@/ui/Pagination';
import { openableRow, Table, tableStyles } from '@/ui/Table';
import { useOperator } from '../OperatorContext';
import ui from '../operator.module.css';
import { VIEWS } from '../views';
import { getTrafficRate, MAX_TRAFFIC_GB } from '@/lib/trafficPricing';
import styles from './coupons.module.css';

// A floor must sit below the cheapest list price in the coupon's range (its largest order), or it would never discount.
const floorLimitCents = (draft: Draft) => Math.round(getTrafficRate(Number(draft.maxTrafficGB) || MAX_TRAFFIC_GB) * 100) - 1;

const PAGE_SIZE = 20;
const USES_PAGE_SIZE = 20;
const VIEW = VIEWS.find((view) => view.key === 'coupons')!;

type Mode = 'details' | 'create' | 'edit';
type Notice = { tone: Tone; text: string };

interface Draft {
  code: string;
  label: string;
  discountPercent: string;
  minimumRateUsd: string;
  minTrafficGB: string;
  maxTrafficGB: string;
  startsAt: string;
  endsAt: string;
  maxUses: string;
  perUserLimit: string;
}

const BLANK: Draft = {
  code: '', label: '', discountPercent: '50', minimumRateUsd: '0.90', minTrafficGB: '1', maxTrafficGB: '100',
  startsAt: '', endsAt: '', maxUses: '', perUserLimit: '1',
};

const STATUS: Record<CouponStatus, { tone: Tone; label: string; icon?: typeof Ban }> = {
  ACTIVE: { tone: 'ok', label: 'Active' },
  SCHEDULED: { tone: 'info', label: 'Scheduled', icon: Clock },
  EXHAUSTED: { tone: 'warn', label: 'Used up' },
  EXPIRED: { tone: 'neutral', label: 'Expired', icon: Clock },
  DISABLED: { tone: 'neutral', label: 'Disabled', icon: Ban },
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const when = (value: string) => dateFormat.format(new Date(value));
const endsText = (value: string | null) => (value ? when(value) : 'No end date');

/** A stored instant as the value a datetime-local input expects, in the operator's own time zone. */
function toLocalInput(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** A datetime-local value (local time, no zone) as the instant the operator meant. */
const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);

function draftOf(coupon: Coupon): Draft {
  return {
    code: coupon.code,
    label: coupon.label ?? '',
    discountPercent: String(coupon.discountPercent),
    minimumRateUsd: (coupon.minimumRateCents / 100).toFixed(2),
    minTrafficGB: String(coupon.minTrafficGB),
    maxTrafficGB: String(coupon.maxTrafficGB),
    startsAt: toLocalInput(coupon.startsAt),
    endsAt: toLocalInput(coupon.endsAt),
    maxUses: coupon.maxUses === null ? '' : String(coupon.maxUses),
    perUserLimit: String(coupon.perUserLimit),
  };
}

function termsOf(draft: Draft): CouponTerms {
  return {
    code: draft.code.trim() || undefined,
    label: draft.label.trim() || null,
    discountPercent: Number(draft.discountPercent),
    minimumRateCents: Math.round(Number(draft.minimumRateUsd) * 100),
    minTrafficGB: Number(draft.minTrafficGB),
    maxTrafficGB: Number(draft.maxTrafficGB),
    startsAt: fromLocalInput(draft.startsAt),
    endsAt: fromLocalInput(draft.endsAt),
    maxUses: draft.maxUses ? Number(draft.maxUses) : null,
    perUserLimit: Number(draft.perUserLimit),
  };
}

/** Checks the rules that span two fields; single-field limits are left to the inputs themselves. */
function crossFieldProblem(draft: Draft): string | null {
  if (Number(draft.minTrafficGB) > Number(draft.maxTrafficGB)) return 'Minimum traffic is larger than maximum traffic. Lower the minimum or raise the maximum.';
  const limit = floorLimitCents(draft);
  if (Math.round(Number(draft.minimumRateUsd) * 100) > limit) {
    return `The lowest price per GB must be at most ${usdFromCents(limit)} for orders up to ${Number(draft.maxTrafficGB)} GB. Lower it or make the largest order smaller.`;
  }
  if (draft.maxUses && Number(draft.perUserLimit) > Number(draft.maxUses)) return 'Uses per customer is larger than the total limit. Lower it or raise the total.';
  if (draft.startsAt && draft.endsAt && new Date(draft.endsAt) <= new Date(draft.startsAt)) return 'The end date is not after the start date. Move the end later.';
  return null;
}

/** Terms freeze once anyone has reserved the coupon, even if that checkout was later released. */
const termsLocked = (coupon: Coupon) => coupon.usage.counted + coupon.usage.released > 0;

function CouponStatusPill({ status }: { status: CouponStatus }) {
  const look = STATUS[status];
  return <StatusPill tone={look.tone} icon={look.icon}>{look.label}</StatusPill>;
}

function UsageMeter({ coupon }: { coupon: Coupon }) {
  const share = coupon.maxUses === null ? null : Math.min(100, (coupon.usage.counted / coupon.maxUses) * 100);
  return (
    <div className={styles.usage}>
      <span className={`${tableStyles.primary} op-num`}>
        {coupon.usage.counted.toLocaleString()}
        <span className={styles.usageOf}>{coupon.maxUses === null ? ' · no limit' : ` / ${coupon.maxUses.toLocaleString()}`}</span>
      </span>
      {share === null ? null : (
        <span className={styles.track} aria-hidden="true">
          <span className={styles.fill} data-full={share >= 100 || undefined} style={{ width: `${share}%` }} />
        </span>
      )}
      <span className={`${tableStyles.secondary} op-num`}>
        {coupon.usage.reserved.toLocaleString()} reserved · {coupon.usage.consumed.toLocaleString()} consumed
      </span>
    </div>
  );
}

/** A number input with its unit drawn inside the box. */
function Unit({ unit, side, children }: { unit: string; side: 'start' | 'end'; children: ReactNode }) {
  return (
    <span className={styles.unit} data-side={side}>
      {children}
      <span className={styles.unitText} aria-hidden="true">{unit}</span>
    </span>
  );
}

function CouponForm({ draft, onChange, id }: { draft: Draft; onChange(next: Draft): void; id: string }) {
  const set = (field: keyof Draft) => (value: string) => onChange({ ...draft, [field]: value });
  const hint = (name: string, text: string) => ({ id: `${id}-${name}-hint`, text });
  return (
    <div className={ui.form}>
      <div className={ui.pair}>
        <Field label="Code customers type" htmlFor={`${id}-code`} hint={hint('code', `${inputRules.couponCode.hint} Leave empty and a random code is made for you.`)}>
          <input
            id={`${id}-code`}
            className={controlMono}
            aria-describedby={`${id}-code-hint`}
            value={draft.code}
            onChange={(event) => set('code')(event.target.value.toUpperCase())}
            pattern="[A-Za-z0-9_\-]{4,32}"
            minLength={inputRules.couponCode.minLength}
            maxLength={inputRules.couponCode.maxLength}
            placeholder="Made automatically"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field label="Internal label" htmlFor={`${id}-label`} hint={hint('label', inputRules.couponLabel.hint)}>
          <input
            id={`${id}-label`}
            className={control}
            aria-describedby={`${id}-label-hint`}
            value={draft.label}
            onChange={(event) => set('label')(event.target.value)}
            maxLength={inputRules.couponLabel.maxLength}
            placeholder="e.g. Autumn newsletter"
          />
        </Field>
      </div>
      <div className={ui.pair}>
        <Field label="Discount" htmlFor={`${id}-discount`} hint={hint('discount', inputRules.couponDiscount.hint)}>
          <Unit unit="%" side="end">
            <input
              id={`${id}-discount`}
              className={control}
              aria-describedby={`${id}-discount-hint`}
              type="number"
              inputMode="numeric"
              required
              min={inputRules.couponDiscount.min}
              max={inputRules.couponDiscount.max}
              step={inputRules.couponDiscount.step}
              value={draft.discountPercent}
              onChange={(event) => set('discountPercent')(event.target.value)}
            />
          </Unit>
        </Field>
        <Field label="Lowest price per GB" htmlFor={`${id}-floor`} hint={hint('floor', `${inputRules.couponMinimumRate.hint} From $0.01 to ${usdFromCents(floorLimitCents(draft))}.`)}>
          <Unit unit="$" side="start">
            <input
              id={`${id}-floor`}
              className={control}
              aria-describedby={`${id}-floor-hint`}
              type="number"
              inputMode="decimal"
              required
              min="0.01"
              max={(floorLimitCents(draft) / 100).toFixed(2)}
              step="0.01"
              value={draft.minimumRateUsd}
              onChange={(event) => set('minimumRateUsd')(event.target.value)}
            />
          </Unit>
        </Field>
      </div>
      <div className={ui.pair}>
        <Field label="Smallest order" htmlFor={`${id}-min-gb`} hint={hint('min-gb', inputRules.couponTrafficRange.hint)}>
          <Unit unit="GB" side="end">
            <input
              id={`${id}-min-gb`}
              className={control}
              aria-describedby={`${id}-min-gb-hint`}
              type="number"
              inputMode="numeric"
              required
              min={inputRules.couponTrafficRange.min}
              max={inputRules.couponTrafficRange.max}
              step={inputRules.couponTrafficRange.step}
              value={draft.minTrafficGB}
              onChange={(event) => set('minTrafficGB')(event.target.value)}
            />
          </Unit>
        </Field>
        <Field label="Largest order" htmlFor={`${id}-max-gb`} hint={hint('max-gb', inputRules.couponTrafficRange.hint)}>
          <Unit unit="GB" side="end">
            <input
              id={`${id}-max-gb`}
              className={control}
              aria-describedby={`${id}-max-gb-hint`}
              type="number"
              inputMode="numeric"
              required
              min={inputRules.couponTrafficRange.min}
              max={inputRules.couponTrafficRange.max}
              step={inputRules.couponTrafficRange.step}
              value={draft.maxTrafficGB}
              onChange={(event) => set('maxTrafficGB')(event.target.value)}
            />
          </Unit>
        </Field>
      </div>
      <div className={ui.pair}>
        <Field label="Starts" htmlFor={`${id}-starts`} hint={hint('starts', `${inputRules.couponDates.hint} Empty starts it now.`)}>
          <input
            id={`${id}-starts`}
            className={control}
            aria-describedby={`${id}-starts-hint`}
            type="datetime-local"
            value={draft.startsAt}
            onChange={(event) => set('startsAt')(event.target.value)}
          />
        </Field>
        <Field label="Ends" htmlFor={`${id}-ends`} hint={hint('ends', `${inputRules.couponDates.hint} Empty never ends.`)}>
          <input
            id={`${id}-ends`}
            className={control}
            aria-describedby={`${id}-ends-hint`}
            type="datetime-local"
            value={draft.endsAt}
            onChange={(event) => set('endsAt')(event.target.value)}
          />
        </Field>
      </div>
      <div className={ui.pair}>
        <Field label="Total uses" htmlFor={`${id}-total`} hint={hint('total', inputRules.couponMaxUses.hint)}>
          <input
            id={`${id}-total`}
            className={control}
            aria-describedby={`${id}-total-hint`}
            type="number"
            inputMode="numeric"
            min={inputRules.couponMaxUses.min}
            max={inputRules.couponMaxUses.max}
            step={inputRules.couponMaxUses.step}
            value={draft.maxUses}
            onChange={(event) => set('maxUses')(event.target.value)}
            placeholder="No limit"
          />
        </Field>
        <Field label="Uses per customer" htmlFor={`${id}-per-user`} hint={hint('per-user', inputRules.couponPerUser.hint)}>
          <input
            id={`${id}-per-user`}
            className={control}
            aria-describedby={`${id}-per-user-hint`}
            type="number"
            inputMode="numeric"
            required
            min={inputRules.couponPerUser.min}
            max={inputRules.couponPerUser.max}
            step={inputRules.couponPerUser.step}
            value={draft.perUserLimit}
            onChange={(event) => set('perUserLimit')(event.target.value)}
          />
        </Field>
      </div>
    </div>
  );
}

const USE_TONE: Record<CouponUse['status'], Tone> = { RESERVED: 'info', CONSUMED: 'ok', RELEASED: 'neutral' };

function UsesTable({ uses }: { uses: CouponUse[] }) {
  return (
    <Table label="Checkouts that used this coupon">
      <thead>
        <tr><th>Customer</th><th>Use</th><th className={tableStyles.end}>Paid</th><th>Payment</th></tr>
      </thead>
      <tbody>
        {uses.map((use) => (
          <tr key={use.id}>
            <td data-label="Customer">
              <span className={tableStyles.primary}>{use.user.email ?? 'Unknown customer'}</span>
              <span className={tableStyles.secondary}>{use.user.fullName || 'No name given'}</span>
            </td>
            <td data-label="Use">
              <StatusPill tone={USE_TONE[use.status]}>{plainWords(use.status)}</StatusPill>
              <span className={tableStyles.secondary}>{when(use.reservedAt)}</span>
            </td>
            <td data-label="Paid" className={tableStyles.end}>
              <span className={`${tableStyles.primary} op-num`}>{usdFromCents(use.binancePayment.baseAmountCents)}</span>
              <span className={`${tableStyles.secondary} op-num`}>saved {usdFromCents(use.binancePayment.discountAmountCents)}</span>
            </td>
            <td data-label="Payment">
              <span>{plainWords(use.binancePayment.status)}</span>
              <code className={`${tableStyles.mono} ${styles.wrapId}`}>{use.binancePayment.transactionId}</code>
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export function CouponsView() {
  const { failure, changed, revision } = useOperator();
  const confirm = useConfirm();

  // The campaign list
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [attempt, setAttempt] = useState(0);
  const listKey = `${page}|${applied}|${attempt}|${revision}`;
  const [list, setList] = useState<{ key: string; coupons: Coupon[]; pagination: Page } | null>(null);
  const [listError, setListError] = useState<{ key: string; message: string } | null>(null);
  const [listNotice, setListNotice] = useState<Notice | null>(null);

  // The dialog: one coupon's details, or the create/edit form
  const [mode, setMode] = useState<Mode | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState<'form' | 'end' | 'toggle' | null>(null);
  const [dialogNotice, setDialogNotice] = useState<Notice | null>(null);

  // The selected coupon's uses
  const [usesPage, setUsesPage] = useState(1);
  const usesKey = selectedId ? `${selectedId}|${usesPage}|${revision}` : '';
  const [uses, setUses] = useState<{ key: string; usages: CouponUse[]; pagination: Page } | null>(null);
  const [usesError, setUsesError] = useState<{ key: string; message: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminApi.coupons.list({ page, limit: PAGE_SIZE, search: applied }, { signal: controller.signal })
      .then((data) => setList({ key: listKey, ...data }))
      .catch((error) => {
        if (!isAbort(error)) setListError({ key: listKey, message: failure(error, 'Coupons could not be loaded. Try again in a moment.') });
      });
    return () => controller.abort();
  }, [listKey, page, applied, failure]);

  const showUses = mode === 'details' && selectedId !== null;
  useEffect(() => {
    if (!showUses || !selectedId) return;
    const controller = new AbortController();
    adminApi.coupons.uses(selectedId, { page: usesPage, limit: USES_PAGE_SIZE }, { signal: controller.signal })
      .then((data) => setUses({ key: usesKey, ...data }))
      .catch((error) => {
        if (!isAbort(error)) setUsesError({ key: usesKey, message: failure(error, 'This coupon’s uses could not be loaded. Close and open it again.') });
      });
    return () => controller.abort();
  }, [showUses, usesKey, selectedId, usesPage, failure]);

  const listLoading = list?.key !== listKey && listError?.key !== listKey;
  const failed = listError?.key === listKey ? listError.message : null;
  const coupons = list?.coupons ?? [];
  // Always the freshest copy, so the dialog follows every reload of the list.
  const selected = selectedId ? coupons.find((coupon) => coupon.id === selectedId) ?? null : null;
  const usesLoading = uses?.key !== usesKey && usesError?.key !== usesKey;
  // Uses from a previously opened coupon are never shown for this one.
  const usesHere = uses && selectedId && uses.key.startsWith(`${selectedId}|`) ? uses : null;
  const usesFailed = usesError?.key === usesKey ? usesError.message : null;
  const activeHere = coupons.filter((coupon) => coupon.status === 'ACTIVE').length;
  const reservedHere = coupons.reduce((total, coupon) => total + coupon.usage.reserved, 0);

  function applySearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setApplied(search.trim());
  }

  function clearSearch() {
    setSearch('');
    setApplied('');
    setPage(1);
  }

  function openCreate() {
    setListNotice(null);
    setDialogNotice(null);
    setSelectedId(null);
    setDraft(BLANK);
    setMode('create');
  }

  function openDetails(coupon: Coupon) {
    setListNotice(null);
    setDialogNotice(null);
    setSelectedId(coupon.id);
    setEndDate(toLocalInput(coupon.endsAt));
    setUsesPage(1);
    setMode('details');
  }

  function close() {
    if (saving) return;
    setMode(null);
    setSelectedId(null);
    setDialogNotice(null);
  }

  function startEdit() {
    if (!selected) return;
    setDialogNotice(null);
    setDraft(draftOf(selected));
    setMode('edit');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = crossFieldProblem(draft);
    if (problem) {
      setDialogNotice({ tone: 'bad', text: problem });
      return;
    }
    const editing = mode === 'edit' && selected;
    setSaving('form');
    setDialogNotice(null);
    try {
      const { coupon } = editing ? await adminApi.coupons.update(selected.id, termsOf(draft)) : await adminApi.coupons.create(termsOf(draft));
      const text = `Coupon ${coupon.code} ${editing ? 'updated' : 'created'}.`;
      notifySuccess(text);
      setListNotice({ tone: 'ok', text });
      if (!editing) {
        setPage(1);
        setSearch('');
        setApplied('');
      }
      setMode(null);
      setSelectedId(null);
      changed();
    } catch (error) {
      setDialogNotice({ tone: 'bad', text: failure(error, 'The coupon could not be saved. Check the fields and try again.') });
    } finally {
      setSaving(null);
    }
  }

  async function saveEndDate(coupon: Coupon) {
    setSaving('end');
    setDialogNotice(null);
    try {
      await adminApi.coupons.update(coupon.id, { enabled: coupon.enabled, endsAt: fromLocalInput(endDate) });
      const text = endDate ? `End date of ${coupon.code} saved.` : `${coupon.code} no longer has an end date.`;
      notifySuccess(text);
      setDialogNotice({ tone: 'ok', text });
      changed();
    } catch (error) {
      setDialogNotice({ tone: 'bad', text: failure(error, 'The end date could not be saved. Pick a future date and try again.') });
    } finally {
      setSaving(null);
    }
  }

  async function toggle(coupon: Coupon) {
    const enabling = !coupon.enabled;
    if (!enabling) {
      const sure = await confirm({
        title: `Disable ${coupon.code}?`,
        message: 'Customers can no longer apply this coupon at checkout. Checkouts that already reserved it keep their discount. You can enable it again later.',
        confirmLabel: 'Disable coupon',
        danger: true,
      });
      if (!sure) return;
    }
    setSaving('toggle');
    setDialogNotice(null);
    try {
      await adminApi.coupons.update(coupon.id, { enabled: enabling });
      const text = enabling
        ? `${coupon.code} is enabled. Customers can apply it while it is within its dates and limits.`
        : `${coupon.code} is disabled. Existing reservations stay valid.`;
      notifySuccess(text);
      setDialogNotice({ tone: 'ok', text });
      changed();
    } catch (error) {
      setDialogNotice({ tone: 'bad', text: failure(error, 'The coupon could not be changed. Try again in a moment.') });
    } finally {
      setSaving(null);
    }
  }

  const formId = 'coupon-form';
  const dialogTitle = mode === 'create' ? 'New coupon' : mode === 'edit' ? `Edit ${selected?.code ?? 'coupon'}` : selected?.code ?? 'Coupon';
  const dialogDescription = mode === 'details'
    ? selected?.label || 'No internal label'
    : 'Prices and eligibility are checked again by the server at checkout.';
  const dialogFooter = mode === 'details' ? (
    <Button onClick={close}>Close</Button>
  ) : (
    <>
      <Button onClick={mode === 'edit' ? () => { setDialogNotice(null); setMode('details'); } : close} disabled={saving === 'form'}>
        {mode === 'edit' ? 'Back to details' : 'Cancel'}
      </Button>
      <Button tone="primary" type="submit" form={formId} busy={saving === 'form'} busyText="Saving…">
        {mode === 'edit' ? 'Save changes' : 'Create coupon'}
      </Button>
    </>
  );

  return (
    <PageFrame
      title={VIEW.title}
      lede={VIEW.lede}
      actions={<Button tone="primary" icon={<Plus aria-hidden="true" size={16} />} onClick={openCreate}>Create coupon</Button>}
    >
      <Panel
        title="Campaigns"
        note="Reserved and completed checkouts count toward a coupon’s limits."
        actions={list ? (
          <dl className={styles.summary}>
            <div><dt>On this page</dt><dd className="op-num">{coupons.length}</dd></div>
            <div><dt>Active now</dt><dd className="op-num">{activeHere}</dd></div>
            <div><dt>Reserved uses</dt><dd className="op-num">{reservedHere.toLocaleString()}</dd></div>
          </dl>
        ) : null}
        flush
      >
        <div className={styles.bar}>
          <form className={ui.search} role="search" onSubmit={applySearch}>
            <label htmlFor="coupon-search" className="op-sr">Search coupons by code or label</label>
            <input
              id="coupon-search"
              className={control}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Code or label"
              autoComplete="off"
            />
            <Button type="submit" icon={<Search aria-hidden="true" size={16} />}>Search</Button>
            {applied ? <Button tone="quiet" icon={<X aria-hidden="true" size={16} />} onClick={clearSearch}>Clear</Button> : null}
          </form>
        </div>

        {listNotice || failed ? (
          <div className={styles.notices}>
            {failed ? <Banner tone="bad" action={<Button size="sm" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>}>{failed}</Banner> : null}
            {listNotice ? <Banner tone={listNotice.tone}>{listNotice.text}</Banner> : null}
          </div>
        ) : null}

        {listLoading && !list ? (
          <div className={styles.loading} role="status" aria-label="Loading coupons">
            {[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} height={44} />)}
          </div>
        ) : null}

        {list && list.key === listKey && coupons.length === 0 ? (
          applied ? (
            <EmptyState icon={Search} title={`No coupon matches “${applied}”`} action={<Button onClick={clearSearch}>Show all coupons</Button>}>
              Search looks at the code and the internal label. Check the spelling or clear the search.
            </EmptyState>
          ) : (
            <EmptyState icon={Ticket} title="No coupons yet" action={<Button tone="primary" icon={<Plus aria-hidden="true" size={16} />} onClick={openCreate}>Create coupon</Button>}>
              A coupon gives customers a percentage off at Binance checkout, within the traffic range and limits you set.
            </EmptyState>
          )
        ) : null}

        {coupons.length > 0 ? (
          <div aria-busy={listLoading}>
            <Table label="Coupons">
              <thead>
                <tr><th>Coupon</th><th>Status</th><th>Offer</th><th>Eligible orders</th><th>Ends</th><th>Uses</th></tr>
              </thead>
              <tbody>
                {coupons.map((coupon) => (
                  <tr key={coupon.id} {...openableRow(() => openDetails(coupon), `${coupon.code}, ${STATUS[coupon.status].label}. Open details`, coupon.id === selectedId)}>
                    <td data-label="Coupon">
                      <code className={`${tableStyles.primary} ${styles.code}`}>{coupon.code}</code>
                      <span className={tableStyles.secondary}>{coupon.label || 'No internal label'}</span>
                    </td>
                    <td data-label="Status"><CouponStatusPill status={coupon.status} /></td>
                    <td data-label="Offer">
                      <span className={`${tableStyles.primary} op-num`}>{coupon.discountPercent}% off</span>
                      <span className={`${tableStyles.secondary} op-num`}>minimum {usdFromCents(coupon.minimumRateCents)}/GB</span>
                    </td>
                    <td data-label="Eligible orders">
                      <span className="op-num">{coupon.minTrafficGB}–{coupon.maxTrafficGB} GB</span>
                      <span className={`${tableStyles.secondary} op-num`}>{countOf(coupon.perUserLimit, 'use')} per customer</span>
                    </td>
                    <td data-label="Ends" className="op-num">{endsText(coupon.endsAt)}</td>
                    <td data-label="Uses"><UsageMeter coupon={coupon} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              page={page}
              totalPages={list?.pagination.totalPages ?? 1}
              total={list?.pagination.total ?? 0}
              pageSize={PAGE_SIZE}
              noun="coupons"
              busy={listLoading}
              onPage={setPage}
            />
          </div>
        ) : null}
      </Panel>

      <Dialog
        open={mode !== null && (mode === 'create' || selected !== null)}
        onClose={close}
        title={dialogTitle}
        description={dialogDescription}
        footer={dialogFooter}
        wide
        dismissible={saving === null}
      >
        {dialogNotice ? <Banner tone={dialogNotice.tone}>{dialogNotice.text}</Banner> : null}

        {mode === 'create' || mode === 'edit' ? (
          <form id={formId} onSubmit={submit}>
            <p className={`${ui.muted} ${styles.formLead}`}>
              {mode === 'edit'
                ? 'These terms can be changed only until the first checkout reserves the coupon.'
                : 'Only the discount, lowest price, order range and uses per customer are required.'}
            </p>
            <CouponForm id={mode} draft={draft} onChange={setDraft} />
          </form>
        ) : null}

        {mode === 'details' && selected ? (
          <>
            <dl className={ui.facts}>
              <div>
                <dt>Discount</dt>
                <dd>{selected.discountPercent}% off<span className={styles.factNote}>never below {usdFromCents(selected.minimumRateCents)}/GB</span></dd>
              </div>
              <div>
                <dt>Eligible orders</dt>
                <dd>{selected.minTrafficGB}–{selected.maxTrafficGB} GB<span className={styles.factNote}>{countOf(selected.perUserLimit, 'use')} per customer</span></dd>
              </div>
              <div>
                <dt>Uses</dt>
                <dd>
                  {selected.usage.counted.toLocaleString()}{selected.maxUses === null ? ' (no limit)' : ` of ${selected.maxUses.toLocaleString()}`}
                  <span className={styles.factNote}>{selected.usage.released.toLocaleString()} released</span>
                </dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd><CouponStatusPill status={selected.status} /><span className={styles.factNote}>{selected.endsAt ? `ends ${when(selected.endsAt)}` : 'no end date'}</span></dd>
              </div>
            </dl>

            <section className={ui.section} aria-labelledby="coupon-availability">
              <h3 id="coupon-availability" className={ui.sectionTitle}>Availability</h3>
              <p className={ui.muted}>
                {termsLocked(selected)
                  ? 'The discount, eligible orders and limits are locked because checkouts have already used this coupon. You can still move the end date or switch it off.'
                  : 'Nobody has used this coupon yet, so all of its terms can still be edited.'}
              </p>
              <div className={styles.endRow}>
                <Field label="End date" htmlFor="coupon-end-date" note="Clear it to keep the coupon running with no end date.">
                  <input
                    id="coupon-end-date"
                    className={control}
                    type="datetime-local"
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                  />
                </Field>
                <Button onClick={() => void saveEndDate(selected)} busy={saving === 'end'} busyText="Saving…" disabled={saving !== null && saving !== 'end'}>
                  Save end date
                </Button>
              </div>
              <div className={ui.row}>
                <Button
                  tone={selected.enabled ? 'danger' : 'primary'}
                  onClick={() => void toggle(selected)}
                  busy={saving === 'toggle'}
                  busyText={selected.enabled ? 'Disabling…' : 'Enabling…'}
                  disabled={saving !== null && saving !== 'toggle'}
                >
                  {selected.enabled ? 'Disable coupon' : 'Enable coupon'}
                </Button>
                {!termsLocked(selected) ? <Button tone="quiet" onClick={startEdit} disabled={saving !== null}>Edit terms</Button> : null}
              </div>
            </section>

            <section className={ui.section} aria-labelledby="coupon-uses">
              <h3 id="coupon-uses" className={ui.sectionTitle}>Checkouts that used it</h3>
              <p className={ui.muted}>Each use stays linked to its Binance checkout, including released ones.</p>
              {usesFailed ? <Banner tone="bad">{usesFailed}</Banner> : null}
              {usesLoading && !usesHere ? (
                <div className={styles.loadingTight} role="status" aria-label="Loading uses">
                  {[0, 1, 2].map((row) => <Skeleton key={row} height={36} />)}
                </div>
              ) : null}
              {usesHere && usesHere.key === usesKey && usesHere.usages.length === 0 ? (
                <p className={ui.muted}>No checkout has used this coupon yet.</p>
              ) : null}
              {usesHere && usesHere.usages.length > 0 ? (
                <div className={styles.usesBox} aria-busy={usesLoading}>
                  <UsesTable uses={usesHere.usages} />
                  <Pagination
                    page={usesPage}
                    totalPages={usesHere.pagination.totalPages}
                    total={usesHere.pagination.total}
                    pageSize={USES_PAGE_SIZE}
                    noun="uses"
                    busy={usesLoading}
                    onPage={setUsesPage}
                  />
                </div>
              ) : null}
            </section>
          </>
        ) : null}
      </Dialog>
    </PageFrame>
  );
}
