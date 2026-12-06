import assert from "node:assert/strict";
import test from "node:test";

const brandKeys = Object.keys(process.env).filter((key) => key.startsWith("NEXT_PUBLIC_"));

// brand.ts reads the environment once at import, so each case loads a fresh module instance.
async function loadBrand(env: Record<string, string>) {
  const saved = Object.fromEntries(brandKeys.map((key) => [key, process.env[key]]));
  for (const key of brandKeys) delete process.env[key];
  Object.assign(process.env, env);
  try {
    return await import(`./brand.ts?case=${Math.random()}`) as typeof import("./brand.ts");
  } finally {
    for (const key of Object.keys(env)) delete process.env[key];
    Object.assign(process.env, saved);
  }
}

test("defaults are provider-neutral", async () => {
  const { publicBrand, proxyExample } = await loadBrand({});
  assert.equal(publicBrand.name, "opproxy");
  assert.equal(proxyExample.username, "user_opproxy");
  assert.equal(/evomi/iu.test(JSON.stringify({ publicBrand, proxyExample })), false);
});

test("configured values are trimmed and the slug is filename-safe", async () => {
  const { publicBrand, proxyExample } = await loadBrand({ NEXT_PUBLIC_BRAND_NAME: "  Atlas Proxy!  ", NEXT_PUBLIC_PROXY_HOST: " gw.atlas.test " });
  assert.equal(publicBrand.name, "Atlas Proxy!");
  assert.equal(publicBrand.slug, "atlas_proxy");
  assert.equal(proxyExample.host, "gw.atlas.test");
});

test("unsafe URLs and invalid colors fall back to defaults", async () => {
  const { publicBrand } = await loadBrand({
    NEXT_PUBLIC_SUPPORT_URL: "javascript:alert(1)",
    NEXT_PUBLIC_ANNOUNCEMENT_URL: "not a url",
    NEXT_PUBLIC_BRAND_PRIMARY: "red; background:url(x)",
    NEXT_PUBLIC_BRAND_ACCENT: "#12345",
    NEXT_PUBLIC_BRAND_DARK: "#ABCDEF",
  });
  assert.equal(publicBrand.supportUrl, "https://t.me/opproxy_support");
  assert.equal(publicBrand.announcementUrl, publicBrand.supportUrl);
  assert.equal(publicBrand.colors.primary, "#19754e");
  assert.equal(publicBrand.colors.accent, "#70e4b8");
  assert.equal(publicBrand.colors.dark, "#ABCDEF");
});

test("a symbol-only brand name still yields a usable slug", async () => {
  const { publicBrand } = await loadBrand({ NEXT_PUBLIC_BRAND_NAME: "★★★" });
  assert.equal(publicBrand.slug, "opproxy");
});
