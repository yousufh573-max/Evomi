export type ProductKey =
  | "residential"
  | "sharedDataCenter"
  | "mobile"
  | "isp"
  | "browser"
  | "scraper"
  | "static"
  | "dataCenter"
  | "dataCenterIPV6"
  | "residentialIPV6";

export interface ProductAccount {
  balance?: number;
  credits?: number;
  proxy_key?: string;
  threadCap?: number;
  expiresAt?: string;
  expiresInHours?: number;
}

export interface PublicCustomer extends Omit<Customer, "products"> {
  products: Partial<Record<ProductKey, Omit<ProductAccount, "proxy_key">>>;
}

export interface Customer {
  email: string;
  username: string;
  created_at: string;
  updated_at: string;
  premium?: boolean;
  products: Partial<Record<ProductKey, ProductAccount>>;
}

export interface ResellerAccount {
  username: string;
  created_at: string;
  updated_at: string;
  products: Partial<Record<ProductKey, Pick<ProductAccount, "balance" | "credits">>>;
}

export interface UsageProduct {
  name: string;
  totalBandwidth: number;
  stats: Record<string, number>;
}

export interface UsageData {
  products: UsageProduct[];
}

export interface EvomiEnvelope<T> {
  status: number;
  message: string;
  timestamp: number;
  data: T;
}

export interface ProxyCity {
  id: string;
  name: string;
  country_code: string;
}

export interface ProxyRegion {
  id: string;
  name: string;
}

export interface ProxyIsp {
  label: string;
  countries: string[];
}

export interface ProxyContinent {
  name: string;
  countries: Record<string, string>;
}

export interface ProxyProductSettings {
  countries: Record<string, string>;
  cities: { data: ProxyCity[] };
  regions: { data: ProxyRegion[] };
  isp: Record<string, ProxyIsp>;
  asn: string[];
  maxmindIsp: Record<string, ProxyIsp>;
  maxmindAsn: string[];
  continents: Record<string, ProxyContinent>;
}

export interface ProxySettings {
  residential: ProxyProductSettings;
  sharedDataCenter?: ProxyProductSettings;
  mobile?: ProxyProductSettings;
}

export interface ResidentialProxySettingsResponse {
  data: ProxyProductSettings;
  meta: {
    fetchedAt: number;
    cached: boolean;
  };
}
