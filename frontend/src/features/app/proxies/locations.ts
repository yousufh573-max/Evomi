import { api } from '@/lib/api';
import { locationCache } from '@/lib/locationOptions';

/** The app-wide location lists, fetched through the shared cache. */
export const loadLocations = locationCache((list, country) => {
  switch (list) {
    case 'city': return api.proxy.getCities({ poolType: 'residential', country }).then((data) => data.cities);
    case 'region': return api.proxy.getRegions({ poolType: 'residential', country }).then((data) => data.regions);
    case 'isp': return api.proxy.getIsps({ poolType: 'residential', country }).then((data) => data.isps);
    case 'asn': return api.proxy.getAsns().then((data) => data.asns);
  }
});
