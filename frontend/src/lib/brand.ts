const DEFAULT_BRAND = 'opproxy';

function text(value: string | undefined, fallback: string) {
  const normalized = value?.trim();
  return normalized || fallback;
}

function publicUrl(value: string | undefined, fallback: string) {
  try {
    const url = new URL(value?.trim() || fallback);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

function hex(value: string | undefined, fallback: string) {
  const normalized = value?.trim();
  return normalized && /^#[0-9a-f]{6}$/i.test(normalized) ? normalized : fallback;
}

const name = text(process.env.NEXT_PUBLIC_BRAND_NAME, DEFAULT_BRAND);
const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || DEFAULT_BRAND;
const supportUrl = publicUrl(process.env.NEXT_PUBLIC_SUPPORT_URL, 'https://t.me/opproxy_support');

export const publicBrand = {
  name,
  slug,
  descriptor: text(process.env.NEXT_PUBLIC_BRAND_DESCRIPTOR, 'Residential proxy platform'),
  supportUrl,
  supportLabel: text(process.env.NEXT_PUBLIC_SUPPORT_LABEL, 'Contact support'),
  announcementUrl: publicUrl(process.env.NEXT_PUBLIC_ANNOUNCEMENT_URL, supportUrl),
  announcementLabel: text(process.env.NEXT_PUBLIC_ANNOUNCEMENT_LABEL, 'Service updates'),
  proxyHost: text(process.env.NEXT_PUBLIC_PROXY_HOST, 'proxy.example.com'),
  proxyPort: text(process.env.NEXT_PUBLIC_PROXY_PORT, '1000'),
  // HTTPS proxies need the backend's PROXY_HTTPS_HOST; public copy mentions HTTPS only when this is "true".
  proxyHttpsEnabled: process.env.NEXT_PUBLIC_PROXY_HTTPS_ENABLED === 'true',
  colors: {
    primary: hex(process.env.NEXT_PUBLIC_BRAND_PRIMARY, '#19754e'),
    primaryHover: hex(process.env.NEXT_PUBLIC_BRAND_PRIMARY_HOVER, '#115e3e'),
    accent: hex(process.env.NEXT_PUBLIC_BRAND_ACCENT, '#70e4b8'),
    markLight: hex(process.env.NEXT_PUBLIC_BRAND_MARK_LIGHT, '#cdf6e4'),
    dark: hex(process.env.NEXT_PUBLIC_BRAND_DARK, '#0e3626'),
  },
} as const;

/** The protocols public copy may promise: HTTPS only when the deployment offers it. */
export const proxyProtocols = publicBrand.proxyHttpsEnabled ? ['HTTP', 'HTTPS', 'SOCKS5'] as const : ['HTTP', 'SOCKS5'] as const;
export const proxyProtocolsText = proxyProtocols.join(', ').replace(/, ([^,]+)$/u, ' and $1');

export const proxyExample = {
  host: publicBrand.proxyHost,
  port: publicBrand.proxyPort,
  username: `user_${publicBrand.slug}`,
} as const;
