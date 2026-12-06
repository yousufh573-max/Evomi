'use client';

import { Download, RefreshCw, RotateCcw, ShoppingCart } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { publicBrand } from '@/lib/brand';
import { countOf } from '@/lib/format';
import { HttpError, isAbort } from '@/lib/http';
import { keepListed, perCountry, placeLabel, stillApplies, type LocationList } from '@/lib/locationOptions';
import { resolveStoredCode } from '@/lib/locationCodes';
import { notifySuccess } from '@/lib/notify';
import {
  ASN_TARGETING, DEFAULT_SETTINGS, ISP_TARGETING, LINE_FORMATS, listRequest, MAX_LINES, MAX_STICKY_MINUTES, schemeFor, SEED, settingsProblem, testCommand,
  type LocationScope, type ProxySettings,
} from '@/lib/proxyConfig';
import { BUY_TRAFFIC } from '@/lib/routes';
import { useSession } from '@/lib/session';
import type { GatewayProxyListQuery, ProxyCountry, ProxyCredentials, ProxyLocationOption } from '@/lib/types';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button, ButtonLink } from '@/ui/Button';
import { useConfirm } from '@/ui/Confirm';
import { CopyButton } from '@/ui/CopyButton';
import { Banner, EmptyState, Skeleton } from '@/ui/Feedback';
import { control, controlMono, Field, Hint } from '@/ui/Field';
import { Picker } from '@/ui/Picker';
import { Segmented } from '@/ui/Segmented';
import { useAccountData } from '../AccountData';
import { LineAnatomy } from './LineAnatomy';
import { SupportBar } from './SupportBar';
import { TrafficCard } from './TrafficCard';
import { loadLocations } from './locations';
import { PaymentsCard, UsageCard } from './SideCards';
import { useProxySettings } from './useProxySettings';
import styles from './proxies.module.css';

// Settings change as people type; the server is asked for new lines once they pause.
const LINES_AFTER_MS = 300;
// "Check a line works" is hidden for now but keeps its space, so the Proxy List box stays the same size; set to true to show it.
const SHOW_TEST_COMMAND = false;

const SCOPES: { value: LocationScope; label: string }[] = [
  { value: 'country', label: 'Country' },
  { value: 'anywhere', label: 'Anywhere' },
];

type Lists = Record<LocationList, ProxyLocationOption[]>;
const NO_LISTS: Lists = { city: [], region: [], isp: [], asn: [] };
const NO_COUNTRIES: Record<LocationList, string> = { city: '', region: '', isp: '', asn: '' };
const toOptions = (places: (ProxyLocationOption | ProxyCountry)[]) => places.map((place) => ({ value: place.code, label: placeLabel(place) }));

export function ProxiesPage() {
  const { user } = useSession();
  const { summary, error: accountError } = useAccountData();
  const confirm = useConfirm();
  const { settings: stored, seed, loaded, update, replaceSeed, reset } = useProxySettings(user!.id);

  const [credentials, setCredentials] = useState<ProxyCredentials | null>(null);
  const [credentialsError, setCredentialsError] = useState<string | null>(null);
  const [countries, setCountries] = useState<ProxyCountry[]>([]);
  const [countriesFailed, setCountriesFailed] = useState<{ message: string; retryable: boolean } | null>(null);
  const [countriesAttempt, setCountriesAttempt] = useState(0);
  const [lists, setLists] = useState<Lists>(NO_LISTS);
  // The country each per-country list was loaded for, so a list for the previous country is never offered.
  const [listedFor, setListedFor] = useState(NO_COUNTRIES);
  const [loadingList, setLoadingList] = useState<LocationList | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [lines, setLines] = useState<{ key: string; lines: string[]; previousFirst: string | null } | null>(null);
  const [linesError, setLinesError] = useState<{ key: string; message: string } | null>(null);
  const [renewing, setRenewing] = useState(false);

  const hasAccount = Boolean(summary?.hasProxyAccount);

  // Credentials exist only once traffic has been bought and the account provisioned.
  useEffect(() => {
    if (!hasAccount) return;
    const controller = new AbortController();
    api.user.getProxyCredentials({ signal: controller.signal })
      .then((response) => {
        if (response.credentials) setCredentials(response.credentials);
        else setCredentialsError('Your proxy login is still being set up. Refresh in a minute.');
      })
      .catch((reason) => {
        if (!isAbort(reason)) setCredentialsError(reason instanceof Error ? reason.message : 'Your proxy login could not be loaded.');
      });
    return () => controller.abort();
  }, [hasAccount]);

  useEffect(() => {
    const controller = new AbortController();
    api.proxy.getCountries('residential', { signal: controller.signal })
      .then((data) => {
        setCountries(data.countries);
        setCountriesFailed(null);
      })
      .catch((reason) => {
        if (isAbort(reason)) return;
        setCountriesFailed({
          message: reason instanceof Error ? reason.message : 'The country list could not be loaded.',
          retryable: reason instanceof HttpError && reason.retryable,
        });
      });
    return () => controller.abort();
  }, [countriesAttempt]);

  // Once countries are known, a remembered country that no longer exists gives way to the first one listed.
  const settings = useMemo(() => {
    if (countries.length === 0) return stored;
    const country = resolveStoredCode(stored.country, countries) || countries[0].code;
    return country === stored.country ? stored : { ...stored, country, cities: [], region: '', isps: [] };
  }, [stored, countries]);
  // The country chosen right now, for answers that arrive after the customer may have moved on.
  const chosenCountry = useRef(settings.country);
  useEffect(() => {
    chosenCountry.current = settings.country;
  }, [settings.country]);

  // Remembered cities are checked against the live list once, without overriding a change the customer made since.
  const rememberedCountry = loaded && settings.scope === 'country' && settings.cities.length ? settings.country : '';
  const [checkedCities, setCheckedCities] = useState(false);
  useEffect(() => {
    if (!rememberedCountry || checkedCities || countries.length === 0) return;
    const before = settings.cities;
    let active = true;
    loadLocations('city', rememberedCountry)
      .then((options) => {
        if (!active) return;
        setCheckedCities(true);
        const kept = keepListed(before, options);
        update((current) => (current.country === rememberedCountry && current.cities === before ? { ...current, cities: kept } : current));
        if (kept.length < before.length) setLocationNotice('A city you used before is no longer offered, so it was removed from your lines.');
      })
      .catch(() => {
        if (active) setLocationNotice('Your saved cities could not be checked against the current list.');
      });
    return () => {
      active = false;
    };
  }, [rememberedCountry, checkedCities, countries.length, settings.cities, update]);

  async function openList(list: LocationList) {
    const country = settings.country;
    if (perCountry(list) && !country) return;
    setLoadingList(list);
    try {
      const options = await loadLocations(list, country);
      // An answer for a country the customer has already left is dropped.
      if (!stillApplies(list, country, chosenCountry.current)) return;
      setLists((all) => ({ ...all, [list]: options }));
      setListedFor((all) => ({ ...all, [list]: country }));
      if (list === 'city') update((current) => (current.country === country ? { ...current, cities: keepListed(current.cities, options) } : current));
      if (list === 'region' && settings.region && !options.some((option) => option.code === settings.region)) {
        update((current) => (current.country === country && current.region === settings.region ? { ...current, region: '' } : current));
        setLocationNotice('The state you used before is no longer listed, so your lines now cover the whole country.');
      }
    } catch (reason) {
      setLocationNotice(reason instanceof Error ? reason.message : 'That list could not be loaded. Try again.');
    } finally {
      setLoadingList((current) => (current === list ? null : current));
    }
  }

  // The optional state list loads when opened, or at once when a state is remembered, to show its name and check it
  // is still offered.
  const autoList: LocationList | null = settings.scope === 'country' && settings.region ? 'region' : null;
  useEffect(() => {
    if (!autoList) return;
    const timer = window.setTimeout(() => void openList(autoList), 0);
    return () => window.clearTimeout(timer);
    // openList reads the current settings; it runs once per newly shown list or country.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoList, settings.country]);

  const problem = settingsProblem(settings);
  const requestKey = credentials && seed && loaded && !problem ? JSON.stringify(listRequest(settings, credentials, seed)) : '';

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.user.getGatewayProxyList(JSON.parse(requestKey) as GatewayProxyListQuery, { signal: controller.signal })
        .then((data) => setLines((current) => ({ key: requestKey, lines: data.proxies, previousFirst: current?.lines[0] ?? null })))
        .catch((reason) => {
          if (!isAbort(reason)) setLinesError({ key: requestKey, message: reason instanceof Error ? reason.message : 'Lines could not be made. Try again.' });
        });
    }, LINES_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [requestKey]);

  const current = lines?.key === requestKey ? lines : null;
  const failure = linesError?.key === requestKey ? linesError.message : null;
  const waiting = Boolean(requestKey) && !current && !failure;
  // While new lines are on their way, the previous ones stay visible (marked busy) so nothing flickers.
  const shown = current ?? (waiting ? lines : null);
  const text = shown?.lines.join('\n') ?? '';
  // The connection details and test command follow the shown lines, so changing a setting never blanks them.
  const first = shown?.lines[0] ?? null;
  const scheme = schemeFor(settings, credentials);
  const command = first ? testCommand(first, settings.format, scheme) : null;

  // A per-country list loaded for a country the customer has since left is shown as empty until it reloads.
  const listed = (list: LocationList) => (perCountry(list) && listedFor[list] !== settings.country ? [] : lists[list]);
  const countryNames = useMemo(() => new Map(countries.map((country) => [country.code, country.name])), [countries]);
  const countryOptions = useMemo(() => toOptions(countries), [countries]);
  const cityOptions = useMemo(() => toOptions(listed('city')), [lists.city, listedFor.city, settings.country]); // eslint-disable-line react-hooks/exhaustive-deps
  const states = listed('region');
  // A state name another country also uses has one gateway code for both, so the line may use either country's IPs.
  const sharedWith = (place: ProxyLocationOption) => (place.countries ?? []).filter((code) => code !== settings.country).map((code) => countryNames.get(code) ?? code);
  // "Whole country" leads the list so a chosen state can be cleared again.
  const stateOptions = useMemo(() => [{ value: '', label: 'Whole country' }, ...states.map((place) => {
    const others = sharedWith(place);
    return { value: place.code, label: others.length ? `${placeLabel(place)} (name also used in ${others.join(', ')})` : placeLabel(place) };
  })], [states, countryNames, settings.country]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosenState = states.find((place) => place.code === settings.region);
  const chosenStateShared = chosenState ? sharedWith(chosenState) : [];
  const ispOptions = useMemo(() => toOptions(listed('isp')), [lists.isp, listedFor.isp, settings.country]); // eslint-disable-line react-hooks/exhaustive-deps
  const asnOptions = useMemo(() => toOptions(lists.asn), [lists.asn]);

  function change(next: Partial<ProxySettings>) {
    // Edits start from what is shown, so a corrected country is kept once the customer touches anything.
    update(() => {
      const merged = { ...settings, ...next };
      // Cities, states and ISPs belong to one country. Cities stay chosen while a state is set; they are switched
      // off and not sent, and apply again once the whole country is back.
      if ('country' in next && next.country !== settings.country) return { ...merged, cities: [], region: '', isps: [] };
      return merged;
    });
  }

  async function newIps() {
    setRenewing(true);
    try {
      const { session } = await api.user.rotateGatewayIp();
      if (!SEED.test(session)) throw new Error('The server sent an unusable session. Try again.');
      replaceSeed(session);
      notifySuccess('Every sticky line now has a new IP. Copy the new lines; open connections keep their IP until they reconnect.', 'new-ips');
    } catch (reason) {
      setLocationNotice(reason instanceof Error ? reason.message : 'New IPs could not be assigned. Try again.');
    } finally {
      setRenewing(false);
    }
  }

  async function startOver() {
    const ok = await confirm({
      title: 'Reset proxy settings?',
      message: `Settings go back to the defaults: ${countryNames.get(DEFAULT_SETTINGS.country) ?? DEFAULT_SETTINGS.country} (whole country), rotating IPs over ${DEFAULT_SETTINGS.protocol.toUpperCase()}. Your login and traffic are not affected.`,
      confirmLabel: 'Reset settings',
    });
    if (ok) reset(DEFAULT_SETTINGS.country);
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${publicBrand.slug}-proxy-list.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!summary) {
    return (
      <PageFrame title="Proxies">
        {accountError ? <Banner tone="bad" title="Your account could not be loaded">{accountError}</Banner> : <Skeleton height={420} />}
      </PageFrame>
    );
  }

  if (!hasAccount) {
    return (
      <PageFrame title="Proxies" lede="Your proxy lines appear here once you have traffic.">
        <Panel>
          <EmptyState
            icon={ShoppingCart}
            title="Buy traffic to get your proxies"
            action={(
              <div className={styles.emptyActions}>
                <ButtonLink href={BUY_TRAFFIC} tone="primary">Buy traffic</ButtonLink>
                <ButtonLink href={`${BUY_TRAFFIC}#redeem`}>Redeem code</ButtonLink>
              </div>
            )}
          >
            Pay for the gigabytes you need or redeem a recharge code. Redeeming a code sets up your login, usually within a minute; after a first payment, our team sets it up. Your lines are then ready to copy right here.
          </EmptyState>
        </Panel>
      </PageFrame>
    );
  }

  const sticky = settings.type === 'sticky';
  // Rotating settings give one line per chosen value (several providers, say); the server's answer is the count.
  const lineCount = sticky ? Number(settings.lines) || 0 : Math.max(1, shown?.lines.length ?? 1);

  return (
    <div className={styles.fill}>
      <SupportBar />
      <PageFrame
        title="Proxies"
        hideTitle
      >
        <span id="new-ips-help" className="op-sr">Gives every sticky line a new IP.</span>
        {credentialsError ? <Banner tone="bad">{credentialsError}</Banner> : null}
        {countriesFailed ? (
          <Banner
            tone="bad"
            action={countriesFailed.retryable ? <Button size="sm" onClick={() => { setCountriesFailed(null); setCountriesAttempt((attempt) => attempt + 1); }}>Try again</Button> : null}
          >
            {countriesFailed.message}
          </Banner>
        ) : null}
        {locationNotice ? <Banner tone="warn" action={<Button size="sm" tone="quiet" onClick={() => setLocationNotice(null)}>Dismiss</Button>}>{locationNotice}</Banner> : null}

        <div className={styles.work}>
          <div className={styles.side}>
            <Panel
              title="Credential Gateway"
              actions={(
                // Ready once the login is loaded and lines are being made without a problem; anything else reads Not Ready.
                credentials && !credentialsError && !problem && !failure && first
                  ? <span className={`${styles.state} ${styles.stateReady}`}>Ready</span>
                  : <span className={`${styles.state} ${styles.stateNot}`}>Not Ready</span>
              )}
            >
              {first ? (
                <LineAnatomy line={first} previous={current?.previousFirst ?? null} format={settings.format} />
              ) : (
                <Skeleton height={54} />
              )}
            </Panel>
            <Panel title="Settings" actions={<Button size="sm" tone="quiet" icon={<RotateCcw aria-hidden="true" size={15} />} onClick={() => void startOver()}>Reset</Button>}>
              <div className={styles.form}>
                <div className="op-hint-scope">
                  <Segmented
                    legend="Location"
                    legendExtra={<Hint id="hint-location-scope" text="Where your IPs come from: one country, or anywhere in the world." />}
                    value={settings.scope}
                    options={SCOPES}
                    onChange={(scope) => change({ scope })}
                    describedBy="hint-location-scope"
                  />
                </div>

                {settings.scope === 'country' ? (
                  <>
                    <Field label="Country" htmlFor="pick-country">
                      {countries.length === 0 && !countriesFailed ? <Skeleton height={40} /> : (
                        <Picker id="pick-country" label="Country" placeholder="Choose a country" options={countryOptions} value={settings.country} onChange={(country) => change({ country })} disabled={countries.length === 0} />
                      )}
                    </Field>
                    <Field
                      label="State or region"
                      htmlFor="pick-state"
                      note={chosenStateShared.length
                        ? `Another country (${chosenStateShared.join(', ')}) has a region with this name, so some IPs may come from there.`
                        : listedFor.region === settings.country && !states.length ? 'No states are listed for this country.'
                          : undefined}
                    >
                      {/* The picker stays mounted while its list loads, so opening it never closes it again. */}
                      <Picker
                        id="pick-state"
                        label="State or region"
                        placeholder="Whole country"
                        options={stateOptions}
                        value={settings.region}
                        onChange={(region) => change({ region })}
                        onOpen={() => void openList('region')}
                        loading={loadingList === 'region' && !states.length}
                        disabled={!settings.country}
                      />
                    </Field>
                    <Field
                      label="Cities"
                      htmlFor="pick-city"
                      note={settings.region ? (
                        <>
                          Cities can&rsquo;t be combined with a state.{' '}
                          <button type="button" className={styles.inlineAction} onClick={() => change({ region: '' })}>Use the whole country</button>
                          {settings.cities.length ? ' to use your chosen cities again.' : ' to pick cities.'}
                        </>
                      ) : undefined}
                    >
                      <Picker
                        id="pick-city"
                        label="Cities"
                        placeholder="Any city"
                        anyLabel="Any city"
                        options={cityOptions}
                        values={settings.cities}
                        onChangeMany={(cities) => change({ cities })}
                        onOpen={() => void openList('city')}
                        loading={loadingList === 'city'}
                        disabled={!settings.country || Boolean(settings.region)}
                        emptyText="No cities are listed for this country."
                      />
                    </Field>
                    {ISP_TARGETING ? (
                      <Field className={styles.wide} label="Internet provider" htmlFor="pick-isp" note={settings.region ? 'Applies within the chosen state.' : undefined}>
                        <Picker id="pick-isp" label="Internet provider" placeholder="Any provider" anyLabel="Any provider" options={ispOptions} values={settings.isps} onChangeMany={(isps) => change({ isps })} onOpen={() => void openList('isp')} loading={loadingList === 'isp'} disabled={!settings.country} emptyText="No providers are listed for this country." />
                      </Field>
                    ) : null}
                    {ASN_TARGETING ? (
                      <Field label="Networks (ASN)" htmlFor="pick-asn" note={settings.region ? 'Not used with a state.' : undefined}>
                        <Picker id="pick-asn" label="Networks" placeholder="Any network" anyLabel="Any network" options={asnOptions} values={settings.asns} onChangeMany={(asns) => change({ asns })} onOpen={() => void openList('asn')} loading={loadingList === 'asn'} disabled={Boolean(settings.region)} />
                      </Field>
                    ) : null}
                  </>
                ) : null}
                {settings.scope === 'anywhere' ? (
                  <p className={styles.aside}>IPs come from any country, which gives the largest pool.</p>
                ) : null}

                <Field className={styles.wide} label="Line format" htmlFor="line-format">
                  <select id="line-format" className={controlMono} value={settings.format} onChange={(event) => change({ format: event.target.value as ProxySettings['format'] })}>
                    {LINE_FORMATS.map((format) => <option key={format.value} value={format.value}>{format.label}</option>)}
                  </select>
                </Field>
                <div className={styles.pair}>
                <Segmented
                  legend="Session type"
                  value={settings.type}
                  options={[{ value: 'rotating', label: 'Rotating' }, { value: 'sticky', label: 'Sticky' }]}
                  onChange={(type) => change({ type })}
                />
                <Segmented
                  legend="Protocol"
                  value={scheme}
                  options={[
                    { value: 'http', label: 'HTTP' },
                    ...(credentials?.httpsHost ? [{ value: 'https' as const, label: 'HTTPS' }] : []),
                    { value: 'socks5', label: 'SOCKS5' },
                  ]}
                  onChange={(protocol) => change({ protocol })}
                />
                </div>
                {sticky ? (
                  <div className={styles.pair}>
                    <Field label="Minutes per IP" htmlFor="sticky-minutes" hint={{ id: 'hint-session-length', text: `Minutes each line keeps the same IP, 1 to ${MAX_STICKY_MINUTES}.` }}>
                      <input id="sticky-minutes" className={control} inputMode="numeric" value={settings.minutes} onChange={(event) => change({ minutes: event.target.value })} aria-describedby="hint-session-length" aria-invalid={problem?.includes('minutes') || undefined} />
                    </Field>
                    <Field label="Lines" htmlFor="line-count" hint={{ id: 'hint-line-count', text: `1 to ${MAX_LINES}, each with its own IP.` }}>
                      <input id="line-count" className={control} inputMode="numeric" value={settings.lines} onChange={(event) => change({ lines: event.target.value })} aria-describedby="hint-line-count" aria-invalid={problem?.includes('lines') || undefined} />
                    </Field>
                  </div>
                ) : null}

                {problem ? <div className={styles.wide}><Banner tone="warn">{problem}</Banner></div> : null}
              </div>
            </Panel>
          </div>

          <div className={styles.side}>
            <TrafficCard />
            <Panel
              title={<span id="proxy-list-title">Proxy List</span>}
              note={problem ? 'Fix the settings to get lines.' : `${countOf(lineCount, 'line')}, ${scheme.toUpperCase()}`}
              actions={(
                <>
                  {sticky ? (
                    <Button size="sm" tone="secondary" icon={<RefreshCw aria-hidden="true" size={15} />} busy={renewing} busyText="Assigning…" disabled={!credentials} onClick={() => void newIps()} aria-describedby="new-ips-help">
                      New IPs
                    </Button>
                  ) : null}
                  <CopyButton text={text} label="Copy all lines" tone="primary" size="sm" disabled={!shown?.lines.length}>Copy all</CopyButton>
                  <Button size="sm" icon={<Download aria-hidden="true" size={16} />} disabled={!shown?.lines.length} onClick={download}>Download</Button>
                </>
              )}
            >
              {credentials || credentialsError ? (
                <textarea
                  className={styles.lines}
                  readOnly
                  aria-labelledby="proxy-list-title"
                  aria-busy={waiting}
                  aria-invalid={Boolean(failure) || undefined}
                  value={problem || failure ? '' : text}
                  placeholder={problem ? 'Fix the settings to get lines.' : 'Making your lines…'}
                  rows={Math.min(Math.max(lineCount, 3), 12)}
                  spellCheck={false}
                />
              ) : (
                <Skeleton height={160} />
              )}
              {failure ? <p className={styles.failure} role="alert">{failure}</p> : null}
              <div className={SHOW_TEST_COMMAND ? styles.test : `${styles.test} ${styles.testHidden}`} aria-hidden={!SHOW_TEST_COMMAND || undefined}>
                <span className={styles.testLabel}>Check a line works</span>
                <div className={styles.testRow}>
                  {command ? <code className={styles.command}>{command}</code> : <Skeleton height={18} width="80%" />}
                  <CopyButton text={command ?? ''} label="Copy test command" tone="quiet" disabled={!command} />
                </div>
                <span className={styles.testNote}>Paste it into a terminal: it prints the IP the line gives you.</span>
              </div>
            </Panel>
          </div>

          <div className={`${styles.side} ${styles.extra}`}>
            <UsageCard />
            <PaymentsCard />
          </div>
        </div>
      </PageFrame>
    </div>
  );
}
