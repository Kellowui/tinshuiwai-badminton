'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';

interface Session {
  District_Name_TC: string;
  Venue_Name_TC: string;
  Venue_Address_TC: string;
  'Venue_Phone_No.': string;
  Facility_Location_Name_TC: string;
  Available_Date: string;
  Session_Start_Time: string;
  Session_End_Time: string;
  Available_Courts: string;
}

const TARGET_VENUES = [
  '天水圍體育館',
  '屏山天水圍體育館',
  '天瑞體育館',
  '天暉路體育館',
];

const API_URL =
  '/api/badminton?venues=' +
  encodeURIComponent(TARGET_VENUES.join(','));

function getDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getNextSevenDates() {
  const dates: string[] = [];
  const today = new Date();

  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() + offset);
    dates.push(getDateKey(date));
  }

  return dates;
}

function formatGridDate(dateStr: string) {
  const d = new Date(dateStr + 'T00:00:00');
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return {
    monthDay: `${d.getMonth() + 1}/${d.getDate()}`,
    weekday: `星期${weekdays[d.getDay()]}`,
  };
}

async function fetchCourtsFromApi(): Promise<{
  sessions: Session[];
  source: 'live' | 'open-data';
}> {
  const res = await fetch(API_URL);
  if (!res.ok) throw new Error('無法取得資料');
  const json: Session[] = await res.json();
  const sessions = json.filter(
    (item) =>
      TARGET_VENUES.some((v) => item.Venue_Name_TC?.includes(v)) &&
      parseInt(item.Available_Courts || '0', 10) > 0
  );
  return {
    sessions,
    source:
      res.headers.get('X-Data-Source') === 'open-data'
        ? 'open-data'
        : 'live',
  };
}

export default function Home() {
  const [data, setData] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedVenue, setSelectedVenue] = useState<string>('全部');
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [dataSource, setDataSource] = useState<
    'live' | 'open-data' | null
  >(null);

  // 供「重新整理」與「重試」按鈕呼叫
  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchCourtsFromApi();
      setData(result.sessions);
      setDataSource(result.source);
      setLastUpdated(new Date().toLocaleString('zh-HK'));
    } catch (e) {
      setError(e instanceof Error ? e.message : '載入失敗');
    } finally {
      setLoading(false);
    }
  }, []);

  // 初始載入與定時輪詢（符合 react-hooks/set-state-in-effect 規範）
  useEffect(() => {
    let ignore = false;

    const run = async () => {
      try {
        const result = await fetchCourtsFromApi();
        if (!ignore) {
          setData(result.sessions);
          setDataSource(result.source);
          setError(null);
          setLastUpdated(new Date().toLocaleString('zh-HK'));
        }
      } catch (e) {
        if (!ignore) {
          setError(e instanceof Error ? e.message : '載入失敗');
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    run();
    const timer = setInterval(run, 60 * 1000);

    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, []);

  const dates = useMemo(() => getNextSevenDates(), []);

  const filtered = useMemo(() => {
    return data
      .filter((d) => {
        if (!dates.includes(d.Available_Date)) return false;
        if (selectedVenue !== '全部' && !d.Venue_Name_TC.includes(selectedVenue))
          return false;
        return true;
      })
      .sort((a, b) => {
        if (a.Available_Date !== b.Available_Date)
          return a.Available_Date.localeCompare(b.Available_Date);
        if (a.Venue_Name_TC !== b.Venue_Name_TC)
          return a.Venue_Name_TC.localeCompare(b.Venue_Name_TC, 'zh-HK');
        return a.Session_Start_Time.localeCompare(b.Session_Start_Time);
      });
  }, [data, dates, selectedVenue]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, Map<string, Session[]>>();
    for (const date of dates) {
      map.set(date, new Map());
    }

    for (const item of filtered) {
      const venues = map.get(item.Available_Date);
      if (!venues) continue;
      if (!venues.has(item.Venue_Name_TC)) {
        venues.set(item.Venue_Name_TC, []);
      }
      venues.get(item.Venue_Name_TC)!.push(item);
    }
    return map;
  }, [dates, filtered]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-emerald-50">
      <header className="bg-emerald-700 text-white shadow-lg">
        <div className="max-w-[1600px] mx-auto px-4 py-5">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            🏸 天水圍羽毛球場空位
          </h1>
          <p className="text-emerald-100 text-sm mt-1">
            SmartPLAY 即時資料；無法存取時使用康文署公開資料
          </p>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-4 py-6">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 mb-6">
          <div className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[140px]">
              <label className="block text-sm font-medium text-slate-600 mb-1">
                場館
              </label>
              <select
                value={selectedVenue}
                onChange={(e) => setSelectedVenue(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
              >
                <option value="全部">全部場館</option>
                {TARGET_VENUES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={handleRefresh}
              disabled={loading}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              {loading ? '載入中…' : '重新整理'}
            </button>
          </div>

          {lastUpdated && (
            <p className="text-xs text-slate-400 mt-3">
              最後更新：{lastUpdated}
            </p>
          )}
          {dataSource === 'open-data' && (
            <p className="mt-2 text-xs text-amber-700">
              SmartPLAY 即時資料暫時無法取得，現正顯示康文署公開資料。
            </p>
          )}
        </div>

        {loading && data.length === 0 ? (
          <div className="text-center py-16 text-slate-500">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-emerald-500 border-t-transparent mb-3" />
            <p>正在載入空位資料…</p>
          </div>
        ) : error ? (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-6 text-center">
            <p className="font-medium">載入失敗</p>
            <p className="text-sm mt-1">{error}</p>
            <button
              onClick={handleRefresh}
              className="mt-3 text-sm underline hover:no-underline"
            >
              重試
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {dates.map((date) => {
              const venues = groupedByDate.get(date) ?? new Map<string, Session[]>();
              const dateLabel = formatGridDate(date);
              const sessionCount = Array.from(venues.values()).reduce(
                (count, sessions) => count + sessions.length,
                0
              );

              return (
                <section
                  key={date}
                  className="min-h-[220px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
                >
                  <div className="border-b border-slate-200 bg-slate-50 px-3 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-lg font-bold text-slate-800">
                          {dateLabel.monthDay}
                        </p>
                        <p className="text-xs text-slate-500">
                          {dateLabel.weekday}
                        </p>
                      </div>
                      <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-700">
                        {sessionCount} 時段
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3 p-3">
                    {venues.size === 0 ? (
                      <p className="py-6 text-center text-sm text-slate-400">
                        暫無可租用時段
                      </p>
                    ) : (
                      Array.from(venues.entries()).map(([venue, sessions]) => (
                        <div key={venue}>
                          <h2 className="mb-2 text-sm font-semibold leading-tight text-slate-800">
                            {venue}
                          </h2>
                          <div className="space-y-1.5">
                            {sessions.map((session, index) => {
                              const courts = parseInt(session.Available_Courts, 10);
                              const isPlenty = courts >= 4;
                              return (
                                <div
                                  key={`${session.Session_Start_Time}-${index}`}
                                  className={`rounded-lg border px-2 py-2 text-xs ${
                                    isPlenty
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                      : 'border-amber-200 bg-amber-50 text-amber-900'
                                  }`}
                                >
                                  <p className="font-semibold">
                                    {session.Session_Start_Time.slice(0, 5)}–
                                    {session.Session_End_Time.slice(0, 5)}
                                  </p>
                                  <p className="mt-0.5 text-[11px] font-medium">
                                    剩 {courts} 場
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}