import { Fragment } from 'react';
import { passwordOptions, splitLine, type LineParts } from '@/lib/proxyConfig';
import type { GatewayProxyFormat } from '@/lib/types';
import { CopyButton } from '@/ui/CopyButton';
import styles from './proxies.module.css';

const OPTION_NAMES: Record<string, string> = {
  country: 'Country',
  city: 'City',
  region: 'State',
  continent: 'Continent',
  isp: 'Provider',
  asn: 'ASN',
  session: 'Session',
  hardsession: 'Session',
  lockedsession: 'Session',
  lifetime: 'Minutes',
};

/** The connection details shown, one row each; location and session options stay in the full line below. */
const SHOWN = new Set(['host', 'port', 'login', 'key']);

interface Segment {
  id: string;
  label: string;
  value: string;
  joiner: string;
}

function segments(parts: LineParts, format: GatewayProxyFormat): Segment[] {
  const { key, options } = passwordOptions(parts.password);
  const password: Segment[] = [
    { id: 'key', label: 'Password', value: key, joiner: '' },
    ...options.map((option) => ({
      id: option.name,
      label: OPTION_NAMES[option.name] ?? option.name,
      value: `${option.name}-${option.value}`,
      joiner: '_',
    })),
  ];
  const host = { id: 'host', label: 'Host', value: parts.host, joiner: '' };
  const port = { id: 'port', label: 'Port', value: parts.port, joiner: ':' };
  const login = { id: 'login', label: 'Login', value: parts.login, joiner: '' };
  if (format === 'host:port:user:pass') {
    return [host, port, { ...login, joiner: ':' }, { ...password[0], joiner: ':' }, ...password.slice(1)];
  }
  return [login, { ...password[0], joiner: ':' }, ...password.slice(1), { ...host, joiner: '@' }, port];
}

/**
 * The first proxy line taken apart, each part labelled. A part that just changed (`previous` differs) flashes once
 * and keeps a bold label until the next change, so customers see what each setting does to the line.
 */
export function LineAnatomy({ line, previous, format }: { line: string; previous: string | null; format: GatewayProxyFormat }) {
  const parts = splitLine(line, format);
  if (!parts) return <code className={styles.rawLine}>{line}</code>;
  const before = previous ? splitLine(previous, format) : null;
  const old = new Map(before ? segments(before, format).map((segment) => [segment.id, segment.value]) : []);
  return (
    <ol className={styles.anatomy} aria-label="Parts of your first proxy line">
      {segments(parts, format).filter((segment) => SHOWN.has(segment.id)).map((segment) => {
        const changed = before !== null && old.get(segment.id) !== segment.value;
        return (
          <Fragment key={segment.id}>
            {segment.joiner ? <li className={styles.joiner} aria-hidden="true">{segment.joiner}</li> : null}
            <li className={`${styles.part} ${changed ? styles.changed : ''}`} key={`${segment.id}:${segment.value}`}>
              <span className={styles.partValue}>{segment.value}</span>
              <span className={styles.partLabel}>{segment.label}</span>
              <span className={styles.partCopy}><CopyButton text={segment.value} label={`Copy ${segment.label.toLowerCase()}`} /></span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
