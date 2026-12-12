import { NextResponse } from 'next/server';

const UPSTREAM =
  'https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/badminton/file';

const TARGET_VENUES = [
  '天水圍體育館',
  '屏山天水圍體育館',
  '天瑞體育館',
  '天暉路體育館',
];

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

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const res = await fetch(UPSTREAM, {
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent':
          'Mozilla/5.0 (compatible; TinShuiWaiBadminton/1.0; +https://github.com)',
      },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Upstream error: ${res.status}` },
        { status: 502 }
      );
    }

    const data: unknown = await res.json();

    // Only keep Tin Shui Wai venues with available courts
    const filtered = (Array.isArray(data) ? (data as BadmintonCourtSlot[]) : []).filter(
      (item) =>
        TARGET_VENUES.some((v) => item.Venue_Name_TC?.includes(v)) &&
        parseInt(item.Available_Courts || '0', 10) > 0
    );

    return NextResponse.json(filtered, {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: 'Failed to fetch data' },
      { status: 500 }
    );
  }
}