import type {
  Customer,
  EvomiEnvelope,
  ProductAccount,
  ProxyContinent,
  ProxyIsp,
  ProxyProductSettings,
  ProxySettings,
  ResellerAccount,
  UsageData,
} from "./evomi-types.ts";

type Validator<T> = (value: unknown) => T;

function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function string(value: unknown, label: string): string {
  if (typeof value !== "string") throw new TypeError(`${label} must be a string.`);
  return value;
}

function number(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number.`);
  }
  return value;
}

function optionalString(value: unknown, label: string): string | undefined {
  return value === undefined ? undefined : string(value, label);
}

function optionalNumber(value: unknown, label: string): number | undefined {
  return value === undefined ? undefined : number(value, label);
}

function stringMap(value: unknown, label: string): Record<string, string> {
  const source = record(value, label);
  return Object.fromEntries(Object.entries(source).map(([key, item]) => [key, string(item, `${label}.${key}`)]));
}

function stringList(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) throw new TypeError(`${label} must be an array.`);
  return value.map((item, index) => string(item, `${label}[${index}]`));
}

function productAccount(value: unknown, label: string): ProductAccount {
  const source = record(value, label);
  return {
    balance: optionalNumber(source.balance, `${label}.balance`),
    credits: optionalNumber(source.credits, `${label}.credits`),
    proxy_key: optionalString(source.proxy_key, `${label}.proxy_key`),
    threadCap: optionalNumber(source.threadCap, `${label}.threadCap`),
    expiresAt: optionalString(source.expiresAt, `${label}.expiresAt`),
    expiresInHours: optionalNumber(source.expiresInHours, `${label}.expiresInHours`),
  };
}

function products(value: unknown, label: string): Customer["products"] {
  const source = record(value, label);
  return Object.fromEntries(Object.entries(source).map(([key, item]) => [key, productAccount(item, `${label}.${key}`)]));
}

function accountProducts(value: unknown, label: string): ResellerAccount["products"] {
  const source = record(value, label);
  return Object.fromEntries(Object.entries(source).map(([key, item]) => {
    const product = record(item, `${label}.${key}`);
    return [key, {
      balance: optionalNumber(product.balance, `${label}.${key}.balance`),
      credits: optionalNumber(product.credits, `${label}.${key}.credits`),
    }];
  }));
}

export const validateCustomer: Validator<Customer> = (value) => {
  const source = record(value, "customer");
  const premium = source.premium;
  if (premium !== undefined && typeof premium !== "boolean") throw new TypeError("customer.premium must be a boolean.");
  return {
    email: string(source.email, "customer.email"),
    username: string(source.username, "customer.username"),
    created_at: string(source.created_at, "customer.created_at"),
    updated_at: string(source.updated_at, "customer.updated_at"),
    premium,
    products: products(source.products, "customer.products"),
  };
};

export const validateCustomers: Validator<Customer[]> = (value) => {
  if (!Array.isArray(value)) throw new TypeError("customers must be an array.");
  return value.map(validateCustomer);
};

export const validateAccount: Validator<ResellerAccount & { apikey?: string }> = (value) => {
  const source = record(value, "account");
  return {
    username: string(source.username, "account.username"),
    created_at: string(source.created_at, "account.created_at"),
    updated_at: string(source.updated_at, "account.updated_at"),
    products: accountProducts(source.products, "account.products"),
    apikey: optionalString(source.apikey, "account.apikey"),
  };
};

export const validateUsage: Validator<UsageData> = (value) => {
  const source = record(value, "usage");
  if (!Array.isArray(source.products)) throw new TypeError("usage.products must be an array.");
  return {
    products: source.products.map((item, index) => {
      const product = record(item, `usage.products[${index}]`);
      const stats = record(product.stats, `usage.products[${index}].stats`);
      return {
        name: string(product.name, `usage.products[${index}].name`),
        totalBandwidth: number(product.totalBandwidth, `usage.products[${index}].totalBandwidth`),
        stats: Object.fromEntries(Object.entries(stats).map(([key, amount]) => [key, number(amount, `usage.products[${index}].stats.${key}`)])),
      };
    }),
  };
};

function ispMap(value: unknown, label: string): Record<string, ProxyIsp> {
  const source = record(value, label);
  return Object.fromEntries(Object.entries(source).map(([key, item]) => {
    const isp = record(item, `${label}.${key}`);
    return [key, { label: string(isp.label, `${label}.${key}.label`), countries: stringList(isp.countries, `${label}.${key}.countries`) }];
  }));
}

function continentMap(value: unknown, label: string): Record<string, ProxyContinent> {
  const source = record(value, label);
  return Object.fromEntries(Object.entries(source).map(([key, item]) => {
    const continent = record(item, `${label}.${key}`);
    return [key, { name: string(continent.name, `${label}.${key}.name`), countries: stringMap(continent.countries, `${label}.${key}.countries`) }];
  }));
}

function proxyProductSettings(value: unknown, label: string): ProxyProductSettings {
  const source = record(value, label);
  const cities = record(source.cities, `${label}.cities`);
  const regions = record(source.regions, `${label}.regions`);
  if (!Array.isArray(cities.data)) throw new TypeError(`${label}.cities.data must be an array.`);
  if (!Array.isArray(regions.data)) throw new TypeError(`${label}.regions.data must be an array.`);
  return {
    countries: stringMap(source.countries, `${label}.countries`),
    cities: { data: cities.data.map((item, index) => {
      const city = record(item, `${label}.cities.data[${index}]`);
      return { id: string(city.id, `${label}.cities.data[${index}].id`), name: string(city.name, `${label}.cities.data[${index}].name`), country_code: string(city.country_code, `${label}.cities.data[${index}].country_code`) };
    }) },
    regions: { data: regions.data.map((item, index) => {
      const region = record(item, `${label}.regions.data[${index}]`);
      return { id: string(region.id, `${label}.regions.data[${index}].id`), name: string(region.name, `${label}.regions.data[${index}].name`) };
    }) },
    isp: ispMap(source.isp, `${label}.isp`),
    asn: stringList(source.asn, `${label}.asn`),
    maxmindIsp: ispMap(source.maxmindIsp, `${label}.maxmindIsp`),
    maxmindAsn: stringList(source.maxmindAsn, `${label}.maxmindAsn`),
    continents: continentMap(source.continents, `${label}.continents`),
  };
}

export const validateProxySettings: Validator<ProxySettings> = (value) => {
  const source = record(value, "proxy settings");
  return {
    residential: proxyProductSettings(source.residential, "proxy settings.residential"),
    sharedDataCenter: source.sharedDataCenter === undefined ? undefined : proxyProductSettings(source.sharedDataCenter, "proxy settings.sharedDataCenter"),
    mobile: source.mobile === undefined ? undefined : proxyProductSettings(source.mobile, "proxy settings.mobile"),
  };
};

export function validateEnvelope<T>(value: unknown, validateData: Validator<T>): EvomiEnvelope<T> {
  const source = record(value, "response");
  return {
    status: number(source.status, "response.status"),
    message: string(source.message, "response.message"),
    timestamp: number(source.timestamp, "response.timestamp"),
    data: validateData(source.data),
  };
}
