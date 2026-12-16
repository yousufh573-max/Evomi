import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';
import { headers } from 'next/headers';
import './globals.css';
import '@/styles/tokens.css';
import { ClarityTag, PrivacyMask } from '@/features/site/Analytics';
import { proxyProtocolsText, publicBrand } from '@/lib/brand';
import { SessionProvider } from '@/lib/session';
import { ConfirmProvider } from '@/ui/Confirm';
import { Toaster } from '@/ui/Toaster';
import { Snow } from '@/ui/Snow';
import { WinterPromo } from '@/ui/WinterPromo';

const sans = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-sans' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-mono' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001'),
  applicationName: publicBrand.name,
  title: { default: `Residential proxies | ${publicBrand.name}`, template: `%s | ${publicBrand.name}` },
  description: `Rotating and sticky residential proxies over ${proxyProtocolsText}, with country, state and city targeting.`,
  icons: { icon: '/icon.svg' },
  robots: { index: true, follow: true },
};

// Phones: fit the device width, keep pinch-zoom for accessibility, and tint the Android/iOS browser bar in the brand's dark green.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0f1c34',
};

// Deployment colours from NEXT_PUBLIC_BRAND_* (validated in lib/brand.ts) override the default tokens.
function brandColours() {
  const { colors } = publicBrand;
  return `:root{--op-brand:${colors.primary};--op-brand-strong:${colors.primaryHover};--op-mint:${colors.accent};--op-mint-pale:${colors.markLight};--op-forest:${colors.dark};--op-mark-deep:${colors.primary}}`;
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} data-scroll-behavior="smooth">
      <body>
        <style nonce={nonce} dangerouslySetInnerHTML={{ __html: brandColours() }} />
        <SessionProvider>
          <ConfirmProvider>
            <PrivacyMask>{children}</PrivacyMask>
            <Toaster />
            <Snow />
            <WinterPromo />
          </ConfirmProvider>
        </SessionProvider>
        <ClarityTag nonce={nonce} />
      </body>
    </html>
  );
}
