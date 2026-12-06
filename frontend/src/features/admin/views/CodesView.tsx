'use client';

// Recharge codes: generate a batch (shown in full once), take a whole batch out of use, and investigate single codes,
// including the ones whose traffic credit needs an operator's decision. Lists stay masked unless a code is revealed.
import { Ban, Clock, Download, Eye, EyeOff, KeyRound, Plus, Search, Trash2, X } from 'lucide-react';
import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { adminApi, type CdkStatus, type CodeBatch, type Page, type RechargeCode } from '@/lib/adminApi';
import { plainWords } from '@/lib/adminRules';
import { publicBrand } from '@/lib/brand';
import { countOf, formatTrafficGb } from '@/lib/format';
import { isAbort } from '@/lib/http';
import { inputRules } from '@/lib/inputRules';
import { notifySuccess } from '@/lib/notify';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button } from '@/ui/Button';
import { useConfirm } from '@/ui/Confirm';
import { CopyButton } from '@/ui/CopyButton';
import { Banner, EmptyState, Skeleton, StatusPill, type Tone } from '@/ui/Feedback';
import { control, controlMono, controlSmall, Field } from '@/ui/Field';
import { Pagination } from '@/ui/Pagination';
import { Table, tableStyles } from '@/ui/Table';
import { useOperator } from '../OperatorContext';
import ui from '../operator.module.css';
import { VIEWS } from '../views';
import styles from './codes.module.css';

const VIEW = VIEWS.find((view) => view.key === 'cdks')!;
const STATUSES: CdkStatus[] = ['ACTIVE', 'PROCESSING', 'RESOLVING', 'REDEEMED', 'DISABLED', 'REVIEW_REQUIRED', 'EXPIRED'];
const PAGE_SIZES = [20, 50, 100];
const COLUMNS = 8;

type Notice = { tone: Tone; text: string };
type Resolution = 'CONFIRM_APPLIED' | 'CONFIRM_NOT_APPLIED';

const STATUS_LOOK: Record<CdkStatus, { tone: Tone; icon?: typeof Ban }> = {
  ACTIVE: { tone: 'ok' },
  PROCESSING: { tone: 'info' },
  RESOLVING: { tone: 'info' },
  REDEEMED: { tone: 'neutral' },
  DISABLED: { tone: 'neutral', icon: Ban },
  REVIEW_REQUIRED: { tone: 'warn' },
  EXPIRED: { tone: 'neutral', icon: Clock },
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const when = (value: string) => dateFormat.format(new Date(value));
const activeCodes = (count: number) => countOf(count, 'active code');
const batchName = (batch: CodeBatch) => batch.label || `Untitled batch ${batch.id.slice(-6)}`;

function download(filename: string, codes: string[]) {
  const url = URL.createObjectURL(new Blob([`${codes.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** The text explaining why a code is waiting for review, from the most specific source available. */
const reviewText = (code: RechargeCode) => code.reviewReason || code.transaction?.adminNotes || code.providerAction?.errorMessage || null;
const providerState = (code: RechargeCode) => code.providerAction?.status || code.providerStatus || null;

/** Which decisions a code under review allows; the server enforces the same rule. */
function decisionsFor(code: RechargeCode): { pending: boolean; applied: boolean; notApplied: boolean } {
  const status = code.providerStatus;
  if (status === 'PENDING') return { pending: true, applied: false, notApplied: false };
  // Only a credit that landed, or may have landed, can be recorded as added.
  if (status) return { pending: false, applied: status === 'SUCCESS' || status === 'UNKNOWN', notApplied: status !== 'SUCCESS' };
  return { pending: false, applied: false, notApplied: true };
}

function IdLine({ name, value }: { name: string; value: string }) {
  return (
    <span className={styles.idLine}>
      <span className={styles.idName}>{name}</span>
      <code className={`${tableStyles.mono} ${styles.id}`} title={value}>{value}</code>
      <CopyButton text={value} label={`Copy ${name.toLowerCase()} ID`} tone="quiet" />
    </span>
  );
}

export function CodesView() {
  const { failure, changed, revision, inspect } = useOperator();
  const confirm = useConfirm();

  // Generate
  const [quantity, setQuantity] = useState('1');
  const [amountGB, setAmountGB] = useState('1');
  const [label, setLabel] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<string[]>([]);
  const [generateNotice, setGenerateNotice] = useState<Notice | null>(null);

  // Remove a batch
  const [batchSearch, setBatchSearch] = useState('');
  const [batchQuery, setBatchQuery] = useState('');
  const [batchAttempt, setBatchAttempt] = useState(0);
  const batchKey = `${batchQuery}|${batchAttempt}|${revision}`;
  const [batchResult, setBatchResult] = useState<{ key: string; batches: CodeBatch[] } | null>(null);
  const [batchError, setBatchError] = useState<{ key: string; message: string } | null>(null);
  const [batchId, setBatchId] = useState('');
  const [removingBatch, setRemovingBatch] = useState(false);
  const [batchNotice, setBatchNotice] = useState<Notice | null>(null);

  // Investigate
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [status, setStatus] = useState<CdkStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(PAGE_SIZES[0]);
  const [attempt, setAttempt] = useState(0);
  const listKey = `${page}|${limit}|${status}|${applied}|${attempt}|${revision}`;
  const [list, setList] = useState<{ key: string; codes: RechargeCode[]; pagination: Page } | null>(null);
  const [listError, setListError] = useState<{ key: string; message: string } | null>(null);
  const [tableNotice, setTableNotice] = useState<Notice | null>(null);
  // Revealed values belong to one load of the list; any reload hides them again.
  const [revealed, setRevealed] = useState<{ key: string; values: Record<string, string> }>({ key: '', values: {} });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [noteError, setNoteError] = useState<{ id: string; text: string } | null>(null);
  const [working, setWorking] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminApi.codes.list({ page, limit, status: status === 'all' ? undefined : status, search: applied }, { signal: controller.signal })
      .then((data) => setList({ key: listKey, ...data }))
      .catch((error) => {
        if (!isAbort(error)) setListError({ key: listKey, message: failure(error, 'Recharge codes could not be loaded. Try again in a moment.') });
      });
    return () => controller.abort();
  }, [listKey, page, limit, status, applied, failure]);

  useEffect(() => {
    const controller = new AbortController();
    adminApi.codes.batches({ search: batchQuery }, { signal: controller.signal })
      .then((data) => setBatchResult({ key: batchKey, batches: data.batches }))
      .catch((error) => {
        if (!isAbort(error)) setBatchError({ key: batchKey, message: failure(error, 'Batches could not be loaded. Search again in a moment.') });
      });
    return () => controller.abort();
  }, [batchKey, batchQuery, failure]);

  const listLoading = list?.key !== listKey && listError?.key !== listKey;
  const listFailed = listError?.key === listKey ? listError.message : null;
  const codes = list?.codes ?? [];
  const shownValues = revealed.key === listKey ? revealed.values : {};

  const batchesLoading = batchResult?.key !== batchKey && batchError?.key !== batchKey;
  const batchFailed = batchError?.key === batchKey ? batchError.message : null;
  const batches = batchResult?.batches ?? [];
  // A batch that has run out of active codes cannot stay selected.
  const selectedBatch = batches.find((batch) => batch.id === batchId && batch.activeCodeCount > 0) ?? null;

  async function generate(event: FormEvent) {
    event.preventDefault();
    setGenerating(true);
    setGenerateNotice(null);
    try {
      const result = await adminApi.codes.createBatch({
        quantity: Number(quantity),
        amountGB: Number(amountGB),
        label: label.trim() || undefined,
        // The input is local time without a zone; send the instant the operator meant.
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
      });
      setGenerated(result.codes);
      const text = `${countOf(result.codes.length, 'code')} generated. Copy or export them now: the lists below show them masked.`;
      setGenerateNotice(result.capacityWarning ? { tone: 'warn', text: result.capacityWarning } : { tone: 'ok', text });
      notifySuccess(`${countOf(result.codes.length, 'code')} generated.`);
      setQuantity('1');
      setAmountGB('1');
      setLabel('');
      setExpiresAt('');
      setPage(1);
      changed();
    } catch (error) {
      setGenerateNotice({ tone: 'bad', text: failure(error, 'The codes could not be generated. Check the fields and try again.') });
    } finally {
      setGenerating(false);
    }
  }

  function findBatches(event: FormEvent) {
    event.preventDefault();
    setBatchNotice(null);
    setBatchQuery(batchSearch.trim());
    // Searching the same name again still asks the server, so newly made batches show up.
    setBatchAttempt((count) => count + 1);
  }

  async function removeBatch() {
    const batch = selectedBatch;
    if (!batch) return;
    const name = batchName(batch);
    const sure = await confirm({
      title: 'Remove this batch from use?',
      message: `Remove ${activeCodes(batch.activeCodeCount)} from "${name}"? Historical records are kept.`,
      confirmLabel: 'Remove batch codes',
      danger: true,
    });
    if (!sure) return;
    setRemovingBatch(true);
    setBatchNotice(null);
    try {
      const result = await adminApi.codes.disableBatch(batch.id);
      const text = `Removed ${activeCodes(result.disabledCount)} from "${name}". Their history is kept.`;
      setBatchNotice({ tone: 'ok', text });
      notifySuccess(text);
      setBatchId('');
      changed();
    } catch (error) {
      setBatchNotice({ tone: 'bad', text: failure(error, 'The batch could not be removed. Try again in a moment.') });
    } finally {
      setRemovingBatch(false);
    }
  }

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

  async function toggleReveal(code: RechargeCode) {
    if (shownValues[code.id]) {
      const rest = { ...shownValues };
      delete rest[code.id];
      setRevealed({ key: listKey, values: rest });
      return;
    }
    const key = listKey;
    setWorking(`reveal:${code.id}`);
    setTableNotice(null);
    try {
      const result = await adminApi.codes.reveal(code.id);
      setRevealed((current) => ({ key, values: { ...(current.key === key ? current.values : {}), [code.id]: result.code } }));
    } catch (error) {
      setTableNotice({ tone: 'bad', text: failure(error, 'The code could not be revealed. Try again in a moment.') });
    } finally {
      setWorking(null);
    }
  }

  async function exportBatch(batchIdToExport: string) {
    setWorking(`export:${batchIdToExport}`);
    setTableNotice(null);
    try {
      const result = await adminApi.codes.exportBatch(batchIdToExport);
      download(`${publicBrand.slug}-recharge-batch-${batchIdToExport}.txt`, result.codes);
      const text = `Exported ${countOf(result.codes.length, 'code')} from ${result.batch.label ? `"${result.batch.label}"` : 'the batch'}. Keep the file somewhere safe.`;
      setTableNotice({ tone: 'ok', text });
      notifySuccess(text);
    } catch (error) {
      setTableNotice({ tone: 'bad', text: failure(error, 'The batch could not be exported. Try again in a moment.') });
    } finally {
      setWorking(null);
    }
  }

  async function removeCode(code: RechargeCode) {
    const sure = await confirm({
      title: 'Remove this code from use?',
      message: `Remove ${shownValues[code.id] ?? code.code} from active use? Historical records are kept.`,
      confirmLabel: 'Remove code',
      danger: true,
    });
    if (!sure) return;
    setWorking(`disable:${code.id}`);
    setTableNotice(null);
    try {
      await adminApi.codes.disable(code.id);
      const text = 'The code can no longer be redeemed. Its history is kept.';
      setTableNotice({ tone: 'ok', text });
      notifySuccess(text);
      changed();
    } catch (error) {
      setTableNotice({ tone: 'bad', text: failure(error, 'The code could not be removed. Try again in a moment.') });
    } finally {
      setWorking(null);
    }
  }

  async function resolve(code: RechargeCode, resolution: Resolution) {
    const note = (notes[code.id] ?? '').trim();
    if (note.length < inputRules.adminInvestigationNote.minLength) {
      setNoteError({ id: code.id, text: `Write at least ${inputRules.adminInvestigationNote.minLength} characters about what you checked before deciding.` });
      return;
    }
    setNoteError(null);
    const owner = code.redeemer?.email || code.redeemer?.fullName || 'the customer';
    const added = resolution === 'CONFIRM_APPLIED';
    const sure = await confirm({
      title: added ? 'Record the traffic as added?' : 'Record the traffic as not added?',
      message: added
        ? `This records that ${formatTrafficGb(code.amountGB)} reached ${owner}'s balance and completes the redemption. Only choose this after checking the balance.`
        : `This records that no traffic reached ${owner}. The code stays used and cannot be redeemed again; add traffic by hand if the customer should still get it.`,
      confirmLabel: added ? 'Mark added' : 'Mark not added',
    });
    if (!sure) return;
    setWorking(`${resolution}:${code.id}`);
    setTableNotice(null);
    try {
      await adminApi.codes.resolve(code.id, resolution, note);
      const text = added ? 'Recorded as added. The redemption is complete.' : 'Recorded as not added. The code stays used up.';
      setTableNotice({ tone: 'ok', text });
      notifySuccess(text);
      setNotes((current) => ({ ...current, [code.id]: '' }));
      changed();
    } catch (error) {
      setTableNotice({ tone: 'bad', text: failure(error, 'The decision could not be saved. Check the code’s status and try again.') });
    } finally {
      setWorking(null);
    }
  }

  const emptyText = applied
    ? { title: `No code matches “${applied}”`, text: 'Search takes a full code, its last characters, a code ID, a transaction ID, a batch name or the redeeming customer.' }
    : status !== 'all'
      ? { title: `No codes are ${plainWords(status).toLowerCase()}`, text: 'Pick another status, or All statuses.' }
      : { title: 'No recharge codes yet', text: 'Generate a batch above; its codes appear here, masked.' };

  return (
    <PageFrame title={VIEW.title} lede={VIEW.lede}>
      <div className={styles.top}>
        <Panel title="Generate codes" note="Each code adds a whole number of GB once. Full values are shown only here, once." id="codes-generate">
          <div className={ui.stack}>
            {generateNotice ? <Banner tone={generateNotice.tone}>{generateNotice.text}</Banner> : null}
            <form className={ui.form} onSubmit={generate}>
              <div className={ui.pair}>
                <Field label="How many" htmlFor="codes-quantity" hint={{ id: 'codes-quantity-hint', text: inputRules.cdkQuantity.hint }}>
                  <input
                    id="codes-quantity"
                    className={control}
                    aria-describedby="codes-quantity-hint"
                    type="number"
                    inputMode="numeric"
                    required
                    min={inputRules.cdkQuantity.min}
                    max={inputRules.cdkQuantity.max}
                    step={inputRules.cdkQuantity.step}
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                  />
                </Field>
                <Field label="Traffic per code (GB)" htmlFor="codes-amount" hint={{ id: 'codes-amount-hint', text: inputRules.cdkAmount.hint }}>
                  <input
                    id="codes-amount"
                    className={control}
                    aria-describedby="codes-amount-hint"
                    type="number"
                    inputMode="numeric"
                    required
                    min={inputRules.cdkAmount.min}
                    max={inputRules.cdkAmount.max}
                    step={inputRules.cdkAmount.step}
                    value={amountGB}
                    onChange={(event) => setAmountGB(event.target.value)}
                  />
                </Field>
              </div>
              <div className={ui.pair}>
                <Field label="Batch name" htmlFor="codes-label" hint={{ id: 'codes-label-hint', text: inputRules.cdkLabel.hint }}>
                  <input
                    id="codes-label"
                    className={control}
                    aria-describedby="codes-label-hint"
                    maxLength={inputRules.cdkLabel.maxLength}
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                    placeholder="e.g. Reseller pack, October"
                  />
                </Field>
                <Field label="Expires" htmlFor="codes-expiry" hint={{ id: 'codes-expiry-hint', text: inputRules.cdkExpiry.hint }}>
                  <input
                    id="codes-expiry"
                    className={control}
                    aria-describedby="codes-expiry-hint"
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(event) => setExpiresAt(event.target.value)}
                  />
                </Field>
              </div>
              <div className={ui.row}>
                <Button tone="primary" type="submit" icon={<Plus aria-hidden="true" size={16} />} busy={generating} busyText="Generating…">Generate codes</Button>
              </div>
            </form>

            {generated.length > 0 ? (
              <div className={ui.section}>
                <div className={styles.newHead}>
                  <h3 className={ui.sectionTitle} id="codes-new">New codes</h3>
                  <span className={ui.muted}>{countOf(generated.length, 'code')}. They are not shown in full again.</span>
                </div>
                <textarea
                  className={`${controlMono} ${styles.newCodes}`}
                  aria-labelledby="codes-new"
                  readOnly
                  value={generated.join('\n')}
                  rows={Math.min(8, Math.max(3, generated.length))}
                  spellCheck={false}
                />
                <div className={ui.row}>
                  <CopyButton text={generated.join('\n')} label="Copy all new codes" size="md">Copy codes</CopyButton>
                  <Button icon={<Download aria-hidden="true" size={16} />} onClick={() => download(`${publicBrand.slug}-recharge-codes.txt`, generated)}>Export TXT</Button>
                  <Button tone="quiet" onClick={() => setGenerated([])}>Hide new codes</Button>
                </div>
              </div>
            ) : null}
          </div>
        </Panel>

        <Panel title="Remove a whole batch" note="Takes every unused code in one batch out of use. To remove a single code, use its row below." id="codes-batch">
          <div className={ui.stack}>
            {batchNotice ? <Banner tone={batchNotice.tone}>{batchNotice.text}</Banner> : null}
            {batchFailed ? <Banner tone="bad">{batchFailed}</Banner> : null}
            <form className={ui.form} role="search" onSubmit={findBatches}>
              <Field label="Batch name" htmlFor="codes-batch-search" note="Leave empty to list the newest batches.">
                <div className={ui.search}>
                  <input
                    id="codes-batch-search"
                    className={control}
                    type="search"
                    maxLength={inputRules.cdkLabel.maxLength}
                    value={batchSearch}
                    onChange={(event) => setBatchSearch(event.target.value)}
                    placeholder="Part of the batch name"
                    autoComplete="off"
                  />
                  <Button type="submit" icon={<Search aria-hidden="true" size={16} />} busy={batchesLoading} busyText="Finding…">Find batch</Button>
                </div>
              </Field>
            </form>
            <Field
              label="Batch to remove"
              htmlFor="codes-batch-pick"
              note={!batchesLoading && batches.length === 0 ? 'No batch has that name. Try a shorter part of it.' : 'Batches with no active codes left cannot be picked.'}
            >
              <select
                id="codes-batch-pick"
                className={control}
                value={selectedBatch?.id ?? ''}
                disabled={batchesLoading || batches.length === 0}
                onChange={(event) => setBatchId(event.target.value)}
              >
                <option value="">{batchesLoading ? 'Loading batches…' : 'Choose a batch'}</option>
                {batches.map((batch) => (
                  <option key={batch.id} value={batch.id} disabled={batch.activeCodeCount === 0}>
                    {`${batch.label || 'Untitled batch'} – ${batch.activeCodeCount} active – ${formatTrafficGb(batch.amountGB)} – ${batch.id.slice(-6)}`}
                  </option>
                ))}
              </select>
            </Field>
            <div className={ui.row}>
              <Button tone="danger" icon={<Trash2 aria-hidden="true" size={16} />} disabled={!selectedBatch} busy={removingBatch} busyText="Removing…" onClick={() => void removeBatch()}>
                Remove batch codes
              </Button>
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="Investigate codes" note="Find a code by its value or last characters, its ID, a transaction ID, its batch or the customer who used it." flush>
        <div className={styles.bar}>
          <form className={ui.search} role="search" onSubmit={applySearch}>
            <label htmlFor="codes-search" className="op-sr">Search recharge codes</label>
            <input
              id="codes-search"
              className={control}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Full code or its last 1–4 characters, ID, batch, transaction or customer"
              autoComplete="off"
              spellCheck={false}
            />
            <Button type="submit" icon={<Search aria-hidden="true" size={16} />}>Search</Button>
            {applied ? <Button tone="quiet" icon={<X aria-hidden="true" size={16} />} onClick={clearSearch}>Clear</Button> : null}
          </form>
          <span className={styles.filter}>
            <label htmlFor="codes-status">Status</label>
            <select
              id="codes-status"
              className={controlSmall}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as CdkStatus | 'all');
                setPage(1);
              }}
            >
              <option value="all">All statuses</option>
              {STATUSES.map((item) => <option key={item} value={item}>{plainWords(item)}</option>)}
            </select>
          </span>
        </div>

        {listFailed || tableNotice ? (
          <div className={styles.notices}>
            {listFailed ? <Banner tone="bad" action={<Button size="sm" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>}>{listFailed}</Banner> : null}
            {tableNotice ? <Banner tone={tableNotice.tone}>{tableNotice.text}</Banner> : null}
          </div>
        ) : null}

        {list && list.key === listKey && codes.length === 0 ? (
          <EmptyState icon={applied ? Search : KeyRound} title={emptyText.title} action={applied ? <Button onClick={clearSearch}>Clear search</Button> : undefined}>
            {emptyText.text}
          </EmptyState>
        ) : !list && listFailed ? null : (
          <div aria-busy={listLoading || working !== null}>
            <Table label="Recharge codes">
              <thead>
                <tr>
                  <th>Code</th><th className={tableStyles.end}>Traffic</th><th>Batch</th><th>IDs</th>
                  <th>Status</th><th>Used by</th><th>Credit</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {listLoading && !list
                  ? [0, 1, 2, 3, 4].map((row) => (
                    <tr key={row} aria-hidden="true">
                      {Array.from({ length: COLUMNS }, (_, cell) => <td key={cell}><Skeleton height={14} width={cell === 0 ? 150 : 80} /></td>)}
                    </tr>
                  ))
                  : codes.map((code) => {
                    const value = shownValues[code.id];
                    const review = code.status === 'REVIEW_REQUIRED';
                    const decisions = decisionsFor(code);
                    const reason = reviewText(code);
                    const provider = providerState(code);
                    const noteId = `codes-note-${code.id}`;
                    const noteFault = noteError?.id === code.id ? noteError.text : null;
                    const look = STATUS_LOOK[code.status];
                    return (
                      <Fragment key={code.id}>
                        <tr className={review ? styles.flagged : undefined}>
                          <td data-label="Code">
                            <span className={styles.codeLine}>
                              <code className={styles.codeValue} data-revealed={value ? true : undefined}>{value ?? code.code}</code>
                              {value ? <CopyButton text={value} label="Copy revealed code" tone="quiet" /> : null}
                            </span>
                          </td>
                          <td data-label="Traffic" className={`${tableStyles.end} ${tableStyles.primary} op-num`}>{formatTrafficGb(code.amountGB)}</td>
                          <td data-label="Batch">
                            <span>{code.batchLabel || 'Untitled batch'}</span>
                            <span className={`${tableStyles.secondary} op-num`}>expires {code.expiresAt ? when(code.expiresAt) : 'never'}</span>
                          </td>
                          <td data-label="IDs">
                            <span className={styles.ids}>
                              <IdLine name="Code" value={code.id} />
                              <IdLine name="Batch" value={code.batchId} />
                            </span>
                          </td>
                          <td data-label="Status"><StatusPill tone={look.tone} icon={look.icon}>{plainWords(code.status)}</StatusPill></td>
                          <td data-label="Used by">
                            {code.redeemer?.id ? (
                              <>
                                <button type="button" className={styles.person} onClick={() => inspect({ kind: 'customer', userId: code.redeemer!.id! })}>
                                  {code.redeemer.email || code.redeemer.fullName || code.redeemer.id}
                                </button>
                                <span className={`${tableStyles.secondary} op-num`}>{code.redeemedAt ? `redeemed ${when(code.redeemedAt)}` : 'claimed, not completed'}</span>
                              </>
                            ) : <span className={ui.muted}>Unused</span>}
                          </td>
                          <td data-label="Credit">
                            {code.transaction || provider || reason ? (
                              <span className={styles.lines}>
                                {code.transaction ? (
                                  <span className={styles.idLine}>
                                    <span className={styles.idName}>Transaction</span>
                                    <code className={`${tableStyles.mono} ${styles.id}`} title={code.transaction.id}>{code.transaction.id}</code>
                                    <CopyButton text={code.transaction.id} label="Copy transaction ID" tone="quiet" />
                                  </span>
                                ) : null}
                                {code.transaction?.status ? <span>Payment: {plainWords(code.transaction.status)}</span> : null}
                                {code.transaction?.failureCategory ? <span>Failure: {plainWords(code.transaction.failureCategory)}</span> : null}
                                {provider ? <span>Provider: {plainWords(provider)}</span> : null}
                                {reason ? <span className={styles.reason}>Review: {reason}</span> : null}
                              </span>
                            ) : <span className={ui.muted}>No provider activity</span>}
                          </td>
                          <td data-label="Actions">
                            <span className={styles.actions}>
                              <Button
                                size="sm"
                                icon={value ? <EyeOff aria-hidden="true" size={15} /> : <Eye aria-hidden="true" size={15} />}
                                busy={working === `reveal:${code.id}`}
                                disabled={!value && !code.canReveal}
                                title={!value && !code.canReveal ? 'This code can no longer be revealed.' : undefined}
                                onClick={() => void toggleReveal(code)}
                              >
                                {value ? 'Hide' : 'Reveal'}
                              </Button>
                              <Button
                                size="sm"
                                icon={<Download aria-hidden="true" size={15} />}
                                busy={working === `export:${code.batchId}`}
                                onClick={() => void exportBatch(code.batchId)}
                              >
                                Export batch
                              </Button>
                              {code.status === 'ACTIVE' ? (
                                <Button
                                  size="sm"
                                  tone="danger"
                                  icon={<Trash2 aria-hidden="true" size={15} />}
                                  busy={working === `disable:${code.id}`}
                                  onClick={() => void removeCode(code)}
                                >
                                  Remove code
                                </Button>
                              ) : null}
                            </span>
                          </td>
                        </tr>
                        {review ? (
                          <tr className={styles.reviewRow}>
                            <td colSpan={COLUMNS} data-label="Decision">
                              {decisions.pending ? (
                                <p className={styles.pending}>
                                  Provider result pending. The credit is still being checked; a decision becomes possible once it has a result.
                                </p>
                              ) : (
                                <div className={styles.review}>
                                  <Field
                                    label={<>What you checked<span className="op-sr"> for {value ?? code.code}</span></>}
                                    htmlFor={`${noteId}-input`}
                                    hint={{ id: `${noteId}-hint`, text: inputRules.adminInvestigationNote.hint }}
                                    error={noteFault}
                                    errorId={`${noteId}-error`}
                                    className={styles.reviewNote}
                                  >
                                    <textarea
                                      id={`${noteId}-input`}
                                      className={`${control} ${styles.note}`}
                                      aria-describedby={[`${noteId}-hint`, noteFault ? `${noteId}-error` : ''].filter(Boolean).join(' ')}
                                      aria-invalid={noteFault ? true : undefined}
                                      required
                                      minLength={inputRules.adminInvestigationNote.minLength}
                                      maxLength={inputRules.adminInvestigationNote.maxLength}
                                      value={notes[code.id] ?? ''}
                                      onChange={(event) => {
                                        setNotes((current) => ({ ...current, [code.id]: event.target.value }));
                                        if (noteFault) setNoteError(null);
                                      }}
                                      placeholder="e.g. Checked the customer’s balance before and after: no change."
                                    />
                                  </Field>
                                  <span className={styles.decide}>
                                    {decisions.applied ? (
                                      <Button
                                        size="sm"
                                        tone="primary"
                                        busy={working === `CONFIRM_APPLIED:${code.id}`}
                                        disabled={working !== null && working !== `CONFIRM_APPLIED:${code.id}`}
                                        onClick={() => void resolve(code, 'CONFIRM_APPLIED')}
                                      >
                                        Mark added
                                      </Button>
                                    ) : null}
                                    {decisions.notApplied ? (
                                      <Button
                                        size="sm"
                                        busy={working === `CONFIRM_NOT_APPLIED:${code.id}`}
                                        disabled={working !== null && working !== `CONFIRM_NOT_APPLIED:${code.id}`}
                                        onClick={() => void resolve(code, 'CONFIRM_NOT_APPLIED')}
                                      >
                                        Mark not added
                                      </Button>
                                    ) : null}
                                  </span>
                                </div>
                              )}
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
              </tbody>
            </Table>
            {list ? (
              <Pagination
                page={page}
                totalPages={list.pagination.totalPages}
                total={list.pagination.total}
                pageSize={limit}
                noun="codes"
                pageSizes={PAGE_SIZES}
                onPageSize={(size) => {
                  setLimit(size);
                  setPage(1);
                }}
                busy={listLoading}
                onPage={setPage}
              />
            ) : null}
          </div>
        )}
      </Panel>
    </PageFrame>
  );
}
