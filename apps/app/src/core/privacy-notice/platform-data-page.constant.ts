import { config } from '@/config';

// Where the platform says who processes the data and where, on the main host.
export const PLATFORM_DATA_PAGE_URL = `${window.location.protocol}//app.${config.platformDomain}/zpracovani-dat`;
