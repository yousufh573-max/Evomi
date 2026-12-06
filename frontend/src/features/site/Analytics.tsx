'use client';

import { usePathname } from 'next/navigation';
import Script from 'next/script';
import type { ReactNode } from 'react';
import { useSession } from '@/lib/session';

const PROJECT = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
const ENABLED = Boolean(PROJECT && /^[a-z0-9]+$/iu.test(PROJECT));

// The only pages recordings may show unmasked, and the only ones that load the tag. An allowlist, so nothing private
// (the customer app, the console, whatever path the console is served at) has to be named in public code.
const PUBLIC = ['/', '/pricing', '/privacy-policy', '/terms-of-service', '/maintenance'];
const isPublic = (pathname: string) => PUBLIC.includes(pathname.replace(/\/+$/u, '') || '/');

/** Microsoft Clarity, only when a project ID is configured, and only on public pages. */
export function ClarityTag({ nonce }: { nonce?: string }) {
  const pathname = usePathname();
  if (!ENABLED || !isPublic(pathname)) return null;
  return (
    <>
      {/* Queue calls made before the tag arrives; the tag replays them. */}
      <Script id="clarity-queue" strategy="afterInteractive" nonce={nonce}>
        {'window.clarity=window.clarity||function(){(window.clarity.q=window.clarity.q||[]).push(arguments)};'}
      </Script>
      <Script id="clarity-tag" strategy="afterInteractive" nonce={nonce} src={`https://www.clarity.ms/tag/${PROJECT}`} />
    </>
  );
}

/** Marks content that session recordings must not capture: every page but the public ones, and anything signed in. */
export function PrivacyMask({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { status } = useSession();
  const masked = status !== 'signed-out' || !isPublic(pathname);
  return <div data-clarity-mask={masked ? 'true' : undefined}>{children}</div>;
}
