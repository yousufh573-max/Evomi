import { headers } from 'next/headers';
import { HUMAN_CHECK_OFF } from '@/lib/humanCheck';
import { HumanCheckLoader } from './HumanCheckLoader';

/** Server side: passes this request's CSP nonce to the loader, or renders nothing while the check is off. */
export default async function HumanCheckScript() {
  if (HUMAN_CHECK_OFF) return null;
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return <HumanCheckLoader nonce={nonce} />;
}
