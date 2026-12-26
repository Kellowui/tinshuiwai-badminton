import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const preferredRegion = ['iad1'];
export const maxDuration = 60;

const UPSTREAM =
  'https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/badminton/file';
const SMARTPLAY_HOME =
  'https://www.smartplay.lcsd.gov.hk/home?lang=tc';
const SMARTPLAY_DEVICE_TRACE =
  'https://www.smartplay.lcsd.gov.hk/rest/param/api/v1/publ/device-trace-id';
const SMARTPLAY_FACILITY =
  'https://www.smartplay.lcsd.gov.hk/rest/facility-catalog/api/v1/publ/facilities';

const TARGET_VENUES = [
  '天水圍體育館',
  '屏山天水圍體育館',
  '天瑞體育館',
  '天暉路體育館',
];

const YUEN_LONG_DISTRICT_NAMES = new Set(['元朗區', 'Yuen Long']);

// 根據康文署 API 回傳欄位定義介面，取代 any
interface BadmintonCourtSlot {
  District_Name_EN?: string;
  District_Name_TC?: string;
  Venue_Name_EN?: string;
  Venue_Name_TC?: string;
  Venue_Address_EN?: string;
  Venue_Address_TC?: string;
  'Venue_Phone_No.'?: string;
  Venue_Longitude?: string;
  Venue_Latitude?: string;
  Facility_Type_Name_EN?: string;
  Facility_Type_Name_TC?: string;
  Facility_Location_Name_EN?: string;
  Facility_Location_Name_TC?: string;
  Available_Date?: string;
  Session_Start_Time?: string;
  Session_End_Time?: string;
  Available_Courts?: string;
}

interface SmartPlaySession {
  ssnStartTime: string;
  ssnEndTime: string;
  ssnStartDate: string;
  available: boolean;
  sessionCount: number;
}

interface SmartPlayFacilityType {
  fatName?: string;
  sessionList?: SmartPlaySession[];
}

interface SmartPlayVenue {
  venueName?: string;
  fatList?: SmartPlayFacilityType[];
}

interface SmartPlayDistrict {
  distName?: string;
  venueList?: SmartPlayVenue[];
}

interface SmartPlayPeriod {
  distList?: SmartPlayDistrict[];
}

interface SmartPlayFacilityData {
  morning?: SmartPlayPeriod;
  afternoon?: SmartPlayPeriod;
  evening?: SmartPlayPeriod;
}

interface SmartPlayApiResponse<T> {
  code?: string;
  data?: T;
  message?: string;
}

interface LiveAuth {
  cookieHeader: string;
  deviceTraceId: string;
  expiresAt: number;
  forwardedFor?: string;
}

interface FetchResult {
  data: BadmintonCourtSlot[];
  source: 'live' | 'open-data';
}

const SMARTPLAY_REQUEST_HEADERS = {
  Accept: 'application/json',
  'Accept-Language': 'zh-HK',
  channel: 'INTERNET',
  'X-Platform': 'web',
  Origin: 'https://www.smartplay.lcsd.gov.hk',
  Referer: 'https://www.smartplay.lcsd.gov.hk/facilities?lang=tc',
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Dest': 'empty',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36',
};

let liveAuth: LiveAuth | null = null;

let upstreamRefresh: Promise<FetchResult> | null = null;

function getCookieHeader(headers: Headers) {
  const getSetCookie = (
    headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie;
  let setCookies = getSetCookie?.call(headers) ?? [];
  const fallbackCookie = headers.get('set-cookie');

  if (setCookies.length === 0 && fallbackCookie) {
    setCookies = fallbackCookie.split(/,(?=[^;,]+=)/);
  }

  const cookieHeader = setCookies
    .map((cookie) => cookie.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');

  if (!cookieHeader) {
    throw new Error('SmartPLAY did not return session cookies');
  }

  return cookieHeader;
}

async function getLiveAuth(forwardedFor?: string) {
  if (liveAuth && Date.now() < liveAuth.expiresAt) {
    return liveAuth;
  }

  const homeResponse = await fetch(SMARTPLAY_HOME, {
    headers: {
      Accept: 'text/html',
      'User-Agent': SMARTPLAY_REQUEST_HEADERS['User-Agent'],
      ...(forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {}),
    },
    cache: 'no-store',
  });

  if (!homeResponse.ok) {
    throw new Error(`SmartPLAY home error: ${homeResponse.status}`);
  }

  const cookieHeader = getCookieHeader(homeResponse.headers);
  const traceResponse = await fetch(SMARTPLAY_DEVICE_TRACE, {
    method: 'POST',
    headers: {
      ...SMARTPLAY_REQUEST_HEADERS,
      Cookie: cookieHeader,
      'Content-Type': 'application/json',
      ...(forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {}),
    },
    body: '{}',
    cache: 'no-store',
  });

  if (!traceResponse.ok) {
    throw new Error(`SmartPLAY trace error: ${traceResponse.status}`);
  }

  const tracePayload =
    (await traceResponse.json()) as SmartPlayApiResponse<{
      deviceTraceId?: string;
    }>;
  const deviceTraceId = tracePayload.data?.deviceTraceId;

  if (tracePayload.code !== '0' || !deviceTraceId) {
    throw new Error(
      `SmartPLAY trace response error: ${tracePayload.message || tracePayload.code}`
    );
  }

  liveAuth = {
    cookieHeader,
    deviceTraceId,
    expiresAt: Date.now() + 55_000,
    forwardedFor,
  };

  return liveAuth;
}

function transformLiveData(
  data: SmartPlayFacilityData,
  fallbackDate: string
) {
  const sessions: BadmintonCourtSlot[] = [];
  const periods = [data.morning, data.afternoon, data.evening];

  for (const period of periods) {
    for (const district of period?.distList || []) {
      for (const venue of district.venueList || []) {
        if (
          !venue.venueName ||
          !TARGET_VENUES.some((target) => venue.venueName?.includes(target))
        ) {
          continue;
        }

        for (const facilityType of venue.fatList || []) {
          for (const session of facilityType.sessionList || []) {
            if (!session.available || session.sessionCount <= 0) continue;

            sessions.push({
              District_Name_TC: district.distName || '',
              Venue_Name_TC: venue.venueName,
              Venue_Address_TC: '',
              'Venue_Phone_No.': '',
              Facility_Location_Name_TC: facilityType.fatName || '',
              Available_Date: session.ssnStartDate || fallbackDate,
              Session_Start_Time: session.ssnStartTime.slice(0, 5),
              Session_End_Time: session.ssnEndTime.slice(0, 5),
              Available_Courts: String(session.sessionCount),
            });
          }
        }
      }
    }
  }

  return sessions;
}

async function fetchLiveDate(date: string, auth: LiveAuth) {
  const url = new URL(SMARTPLAY_FACILITY);
  url.searchParams.set('faCode', 'BADC');
  url.searchParams.set('playDate', date);

  const response = await fetch(url, {
    headers: {
      ...SMARTPLAY_REQUEST_HEADERS,
      Cookie: auth.cookieHeader,
      'X-Device-Trace-Id': auth.deviceTraceId,
      ...(auth.forwardedFor
        ? { 'X-Forwarded-For': auth.forwardedFor }
        : {}),
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`SmartPLAY facility error: ${response.status}`);
  }

  const payload =
    (await response.json()) as SmartPlayApiResponse<SmartPlayFacilityData>;

  if (payload.code !== '0' || !payload.data) {
    throw new Error(
      `SmartPLAY facility response error: ${payload.message || payload.code}`
    );
  }

  return transformLiveData(payload.data, date);
}

async function fetchLiveData(forwardedFor?: string) {
  const dates = getNextSevenDateKeys();
  let lastError: unknown;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const auth = await getLiveAuth(forwardedFor);
      const results = await Promise.all(
        dates.map((date) => fetchLiveDate(date, auth))
      );
      return results.flat();
    } catch (error) {
      lastError = error;
      liveAuth = null;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  }

  throw lastError;
}

async function fetchOpenData() {
  const response = await fetch(UPSTREAM, {
    headers: {
      Accept: 'application/json',
      'User-Agent':
        'Mozilla/5.0 (compatible; TinShuiWaiBadminton/1.0)',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(55_000),
  });

  if (!response.ok) {
    throw new Error(`Open-data error: ${response.status}`);
  }

  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Open-data response was not an array');
  }

  return data as BadmintonCourtSlot[];
}

async function fetchUpstreamData(forwardedFor?: string) {
  if (upstreamRefresh) return upstreamRefresh;

  upstreamRefresh = (async () => {
    try {
      return {
        data: await fetchLiveData(forwardedFor),
        source: 'live',
      };
    } catch (error) {
      console.error('SmartPLAY live access failed; using open data:', error);
      return {
        data: await fetchOpenData(),
        source: 'open-data',
      };
    }
  })();

  try {
    return await upstreamRefresh;
  } finally {
    upstreamRefresh = null;
  }
}

async function getUpstreamData(forwardedFor?: string) {
  return fetchUpstreamData(forwardedFor);
}

function getNextSevenDateKeys() {
  const today = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(today);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;

  if (!year || !month || !day) return [];

  const hongKongToday = new Date(`${year}-${month}-${day}T12:00:00+08:00`);
  const dates: string[] = [];

  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(hongKongToday);
    date.setDate(hongKongToday.getDate() + offset);
    const dateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Hong_Kong',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const dateYear = dateParts.find((part) => part.type === 'year')?.value;
    const dateMonth = dateParts.find((part) => part.type === 'month')?.value;
    const dateDay = dateParts.find((part) => part.type === 'day')?.value;
    if (dateYear && dateMonth && dateDay) {
      dates.push(`${dateYear}-${dateMonth}-${dateDay}`);
    }
  }

  return dates;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const forwardedFor = request.headers
      .get('x-forwarded-for')
      ?.split(',')[0]
      ?.trim();
    const result = await getUpstreamData(forwardedFor);
    const district = searchParams.get('district');
    const venues = searchParams.get('venues');
    const requestedVenues = venues
      ?.split(',')
      .map((venue) => venue.trim())
      .filter(Boolean);
    const dates = new Set(getNextSevenDateKeys());

    // Filter at the API boundary so the browser only receives relevant rows.
    const filtered = result.data.filter(
      (item) => {
        if (parseInt(item.Available_Courts || '0', 10) <= 0) return false;
        if (!item.Available_Date || !dates.has(item.Available_Date)) return false;

        if (district) {
          const isYuenLongRequest =
            YUEN_LONG_DISTRICT_NAMES.has(district);
          const isYuenLongItem =
            YUEN_LONG_DISTRICT_NAMES.has(item.District_Name_TC || '') ||
            YUEN_LONG_DISTRICT_NAMES.has(item.District_Name_EN || '');

          if (
            (isYuenLongRequest && !isYuenLongItem) ||
            (!isYuenLongRequest &&
              item.District_Name_TC !== district &&
              item.District_Name_EN !== district)
          ) {
            return false;
          }
        } else if (
          requestedVenues?.length
        ) {
          if (
            !requestedVenues.some((venue) =>
              item.Venue_Name_TC?.includes(venue)
            )
          ) {
            return false;
          }
        } else if (
          !TARGET_VENUES.some((venue) =>
            item.Venue_Name_TC?.includes(venue)
          )
        ) {
          return false;
        }

        if (district && requestedVenues?.length) {
          if (
            !requestedVenues.some((venue) =>
              item.Venue_Name_TC?.includes(venue)
            )
          ) {
            return false;
          }
        }

        return true;
      }
    );

    return NextResponse.json(filtered, {
      headers: {
        'Cache-Control': 'no-store',
        'X-Data-Source': result.source,
      },
    });
  } catch (e) {
    console.error('Badminton API failure:', e);
    return NextResponse.json(
      { error: '康體通資料暫時無法取得，請稍後重試' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}