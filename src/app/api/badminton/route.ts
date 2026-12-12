import { NextResponse } from 'next/server';
import fallbackData from '../../../../public/badminton.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UPSTREAM =
  'https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/badminton/file';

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

const CACHE_TTL_MS = 5 * 60 * 1000;
const FALLBACK_DATA = Array.isArray(fallbackData)
  ? (fallbackData as BadmintonCourtSlot[])
  : [];

let upstreamCache: {
  data: BadmintonCourtSlot[];
  expiresAt: number;
} | null = null;

let upstreamRefresh: Promise<BadmintonCourtSlot[]> | null = null;

if (FALLBACK_DATA.length > 0) {
  upstreamCache = {
    data: FALLBACK_DATA,
    expiresAt: 0,
  };
}

async function fetchUpstreamData() {
  if (upstreamRefresh) return upstreamRefresh;

  upstreamRefresh = (async () => {
    let lastError: unknown;

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const res = await fetch(UPSTREAM, {
          next: { revalidate: CACHE_TTL_MS / 1000 },
          headers: {
            Accept: 'application/json',
            'User-Agent':
              'Mozilla/5.0 (compatible; TinShuiWaiBadminton/1.0)',
          },
          signal: AbortSignal.timeout(7_000),
        });

        if (!res.ok) {
          throw new Error(`Upstream error: ${res.status}`);
        }

        const data: unknown = await res.json();
        const records = Array.isArray(data)
          ? (data as BadmintonCourtSlot[])
          : [];

        upstreamCache = {
          data: records,
          expiresAt: Date.now() + CACHE_TTL_MS,
        };

        return records;
      } catch (error) {
        lastError = error;
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }

    if (upstreamCache) {
      console.error('Using cached badminton data:', lastError);
      return upstreamCache.data;
    }
    throw lastError;
  })();

  try {
    return await upstreamRefresh;
  } finally {
    upstreamRefresh = null;
  }
}

async function getUpstreamData() {
  if (upstreamCache && Date.now() < upstreamCache.expiresAt) {
    return upstreamCache.data;
  }

  if (upstreamCache) {
    void fetchUpstreamData().catch((error) => {
      console.error('Background badminton refresh failed:', error);
    });
    return upstreamCache.data;
  }

  return fetchUpstreamData();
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
    const data = await getUpstreamData();
    const district = searchParams.get('district');
    const venues = searchParams.get('venues');
    const requestedVenues = venues
      ?.split(',')
      .map((venue) => venue.trim())
      .filter(Boolean);
    const dates = new Set(getNextSevenDateKeys());

    // Filter at the API boundary so the browser only receives relevant rows.
    const filtered = (Array.isArray(data) ? (data as BadmintonCourtSlot[]) : []).filter(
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
        'Cache-Control':
          'public, s-maxage=300, max-age=60, stale-while-revalidate=600',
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