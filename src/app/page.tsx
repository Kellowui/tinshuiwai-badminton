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

const TIME_SLOTS = Array.from({ length: 16 }, (_, index) => index + 7);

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

function getCourtCount(session: Session) {
  const count = parseInt(session.Available_Courts, 10);
  return Number.isFinite(count) ? count : 0;
}

function getAvailabilityStyle(courtCount: number) {
  if (courtCount >= 4) {
    return 'border-emerald-300 bg-emerald-100 text-emerald-900';
  }
  if (courtCount >= 2) {
    return 'border-amber-300 bg-amber-100 text-amber-900';
  }
  return 'border-red-300 bg-red-100 text-red-900';
}

async function fetchCourtsFromApi(forceRefresh = false): Promise<{
  sessions: Session[];
  source: 'live' | 'open-data';
}> {
  const res = await fetch(
    forceRefresh ? `${API_URL}&refresh=1` : API_URL,
    { cache: forceRefresh ? 'no-store' : 'default' }
  );
  if (!res.ok) throw new Error('無法取得資料');
  const json: Session[] = await res.json();
  const sessions = json.filter(
    (item) =>
      TARGET_VENUES.includes(item.Venue_Name_TC) &&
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
  const [selectedVenue, setSelectedVenue] =
    useState<string>('天暉路體育館');
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [dataSource, setDataSource] = useState<
    'live' | 'open-data' | null
  >(null);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');

  // 供「重新整理」與「重試」按鈕呼叫
  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchCourtsFromApi(true);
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
        if (selectedVenue !== '全部' && d.Venue_Name_TC !== selectedVenue)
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

  const availabilityByDate = useMemo(() => {
    const map = new Map<
      string,
      Map<string, Map<number, number>>
    >();

    for (const item of filtered) {
      const hour = parseInt(item.Session_Start_Time.slice(0, 2), 10);
      if (!TIME_SLOTS.includes(hour)) continue;

      let venues = map.get(item.Available_Date);
      if (!venues) {
        venues = new Map();
        map.set(item.Available_Date, venues);
      }

      let hours = venues.get(item.Venue_Name_TC);
      if (!hours) {
        hours = new Map();
        venues.set(item.Venue_Name_TC, hours);
      }

      const courts = getCourtCount(item);
      hours.set(hour, Math.max(hours.get(hour) || 0, courts));
    }

    return map;
  }, [filtered]);

  const gridVenues =
    selectedVenue === '全部' ? TARGET_VENUES : [selectedVenue];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-emerald-50">
      <header className="bg-emerald-700 text-white shadow-lg">
        <div className="max-w-[1600px] mx-auto px-3 py-4 sm:px-4 sm:py-5">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl md:text-3xl">
            🏸 天水圍羽毛球場空位
          </h1>
          <p className="text-emerald-100 text-sm mt-1">
            SmartPLAY 即時資料；無法存取時使用康文署公開資料
          </p>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-3 py-4 sm:px-4 sm:py-6">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-4 mb-4 sm:mb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:gap-4 sm:items-end">
            <div className="w-full sm:flex-1 sm:min-w-[140px]">
              <label className="block text-sm font-medium text-slate-600 mb-1">
                場館
              </label>
              <select
                value={selectedVenue}
                onChange={(e) => setSelectedVenue(e.target.value)}
                className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
              >
                <option value="全部">全部場館</option>
                {TARGET_VENUES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex w-full justify-between gap-2 sm:w-auto sm:justify-start">
              <div
                className="flex h-11 rounded-lg border border-slate-300 bg-slate-100 p-1"
                aria-label="選擇顯示方式"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-pressed={viewMode === 'list'}
                  aria-label="列表顯示"
                  title="列表顯示"
                  className={`h-9 w-9 rounded-md transition-colors flex items-center justify-center ${
                    viewMode === 'list'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="h-5 w-5"
                  >
                    <path d="M8 6h13M8 12h13M8 18h13" />
                    <path d="M3 6h.01M3 12h.01M3 18h.01" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-pressed={viewMode === 'grid'}
                  aria-label="網格顯示"
                  title="網格顯示"
                  className={`h-9 w-9 rounded-md transition-colors flex items-center justify-center ${
                    viewMode === 'grid'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="h-5 w-5"
                  >
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                    <rect x="14" y="14" width="7" height="7" rx="1" />
                  </svg>
                </button>
              </div>

              <button
                onClick={handleRefresh}
                disabled={loading}
                aria-label={loading ? '正在重新整理' : '重新整理'}
                title={loading ? '正在重新整理' : '重新整理'}
                className="h-11 w-11 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white rounded-lg transition-colors flex items-center justify-center"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`}
                >
                  <path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 4v5h5" />
                  <path d="M4 13a8.1 8.1 0 0 0 15.5 2M20 20v-5h-5" />
                </svg>
              </button>
            </div>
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
          viewMode === 'grid' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-600">
                <span className="font-medium text-slate-700">空位圖例：</span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-emerald-100 ring-1 ring-emerald-300" />
                  4 場或以上
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-amber-100 ring-1 ring-amber-300" />
                  2–3 場
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-red-100 ring-1 ring-red-300" />
                  1 場
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-slate-50 ring-1 ring-slate-200" />
                  暫無時段
                </span>
              </div>

              {selectedVenue !== '全部' && (
                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                  <div className="overflow-x-hidden sm:overflow-x-auto">
                    <table className="w-full table-fixed border-collapse sm:min-w-[1400px]">
                    <colgroup>
                      <col className="w-[68px] sm:w-[170px]" />
                      <col span={16} />
                    </colgroup>
                    <thead>
                      <tr className="h-6 sm:h-12">
                        <th className="border-b border-r border-slate-200 bg-slate-50 px-1 py-0 text-left text-[9px] font-semibold text-slate-600 sm:px-3 sm:text-xs">
                          日期
                        </th>
                        {TIME_SLOTS.map((hour) => (
                          <th
                            key={hour}
                            className="border-b border-r border-slate-200 bg-slate-50 px-0 py-0 text-center text-[8px] font-semibold leading-none text-slate-600 last:border-r-0 sm:px-1 sm:text-xs"
                          >
                            <span className="sm:hidden">{hour}</span>
                            <span className="hidden sm:inline">
                              {String(hour).padStart(2, '0')}:00{' – '}
                              {String(hour + 1).padStart(2, '0')}:00
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {dates.map((date) => {
                        const dateLabel = formatGridDate(date);
                        const venueHours =
                          availabilityByDate
                            .get(date)
                            ?.get(selectedVenue);

                        return (
                          <tr key={date} className="h-6 sm:h-12">
                            <th
                              scope="row"
                              className="border-b border-r border-slate-200 bg-white px-1 py-0 text-left text-[9px] font-semibold leading-tight text-slate-800 sm:px-3 sm:text-sm"
                            >
                              {dateLabel.monthDay}
                              <span className="block text-[8px] font-normal text-slate-500 sm:text-xs">
                                {dateLabel.weekday}
                              </span>
                            </th>
                            {TIME_SLOTS.map((hour) => {
                              const courts = venueHours?.get(hour) ?? 0;
                              return (
                                <td
                                  key={hour}
                                  className="border-b border-r border-slate-200 p-0 text-center align-middle last:border-r-0 sm:p-1"
                                >
                                  {courts > 0 ? (
                                    <div
                                      className={`mx-auto h-2 w-2 rounded-full border sm:flex sm:h-10 sm:w-full sm:items-center sm:justify-center sm:rounded-md sm:text-xs sm:font-semibold ${getAvailabilityStyle(courts)}`}
                                      title={`${dateLabel.monthDay} ${dateLabel.weekday} ${hour}–${hour + 1}：剩 ${courts} 場`}
                                    >
                                      <span className="hidden sm:inline">
                                        {courts} 場
                                      </span>
                                    </div>
                                  ) : (
                                    <div
                                      className="mx-auto h-2 w-2 rounded-full bg-slate-50 sm:h-10 sm:w-full sm:rounded-md"
                                      title={`${dateLabel.monthDay} ${dateLabel.weekday} ${hour}–${hour + 1}：暫無時段`}
                                    />
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                    </table>
                  </div>
                </section>
              )}

              {dates.map((date) => {
                const dateLabel = formatGridDate(date);
                const venues = availabilityByDate.get(date);

                return (
                  <section
                    key={date}
                    className={`overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm ${
                      selectedVenue !== '全部' ? 'hidden' : ''
                    }`}
                  >
                    <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 sm:px-4 sm:py-3">
                      <p className="text-sm font-semibold text-slate-800 sm:text-base sm:font-bold">
                        {dateLabel.monthDay} · {dateLabel.weekday}
                      </p>
                    </div>

                    <div className="sm:hidden">
                      <table className="w-full table-fixed border-collapse">
                        <colgroup>
                          {selectedVenue === '全部' && (
                            <col className="w-[68px]" />
                          )}
                          <col span={16} />
                        </colgroup>
                        <thead>
                          <tr className="h-6">
                            {selectedVenue === '全部' && (
                              <th className="h-6 border-b border-r border-slate-200 bg-slate-50 px-1 py-0 text-left text-[9px] font-semibold text-slate-600">
                                場館
                              </th>
                            )}
                            {TIME_SLOTS.map((hour) => (
                              <th
                                key={hour}
                                className="h-6 border-b border-r border-slate-200 bg-slate-50 px-0 py-0 text-center text-[8px] font-semibold leading-none text-slate-600 last:border-r-0"
                              >
                                {hour}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {gridVenues.map((venue) => (
                            <tr key={venue} className="h-6">
                              {selectedVenue === '全部' && (
                                <th
                                  scope="row"
                                  className="h-6 border-b border-r border-slate-200 bg-white px-1 py-0 text-left text-[9px] font-semibold leading-tight text-slate-800"
                                >
                                  {venue.replace(/體育館$/, '')}
                                </th>
                              )}
                              {TIME_SLOTS.map((hour) => {
                                const courts =
                                  venues?.get(venue)?.get(hour) ?? 0;
                                return (
                                  <td
                                    key={hour}
                                    className="h-6 border-b border-r border-slate-200 p-0 text-center align-middle last:border-r-0"
                                  >
                                    {courts > 0 ? (
                                      <div
                                        className={`mx-auto h-2 w-2 rounded-full border ${getAvailabilityStyle(courts)}`}
                                        title={`${venue} ${hour}–${hour + 1}：剩 ${courts} 場`}
                                      />
                                    ) : (
                                      <div
                                        className="mx-auto h-2 w-2 rounded-full bg-slate-50"
                                        title={`${venue} ${hour}–${hour + 1}：暫無時段`}
                                      />
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div
                      className="hidden overflow-x-auto overscroll-x-contain touch-pan-x sm:block"
                      role="region"
                      aria-label={`${dateLabel.monthDay} 場館時段表`}
                      tabIndex={0}
                    >
                      <table className="w-full min-w-[1400px] table-fixed border-collapse">
                        <colgroup>
                          {selectedVenue === '全部' && (
                            <col className="w-[170px]" />
                          )}
                          <col span={16} />
                        </colgroup>
                        <thead>
                          <tr>
                            {selectedVenue === '全部' && (
                              <th className="sticky left-0 z-10 min-w-[170px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-600">
                                場館
                              </th>
                            )}
                            {TIME_SLOTS.map((hour) => (
                              <th
                                key={hour}
                                className="min-w-[76px] border-b border-r border-slate-200 bg-slate-50 px-1 py-2 text-center text-xs font-semibold text-slate-600 last:border-r-0"
                              >
                                {String(hour).padStart(2, '0')}:00{' – '}
                                {String(hour + 1).padStart(2, '0')}:00
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {gridVenues.map((venue) => (
                            <tr key={venue}>
                              {selectedVenue === '全部' && (
                                <th
                                  scope="row"
                                  className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-3 py-3 text-left text-sm font-semibold text-slate-800"
                                >
                                  {venue.replace(/體育館$/, '')}
                                </th>
                              )}
                              {TIME_SLOTS.map((hour) => {
                                const courts =
                                  venues?.get(venue)?.get(hour) ?? 0;
                                return (
                                  <td
                                    key={hour}
                                    className="border-b border-r border-slate-200 p-1 last:border-r-0"
                                  >
                                    {courts > 0 ? (
                                      <div
                                        className={`flex h-10 items-center justify-center rounded-md border text-xs font-semibold ${getAvailabilityStyle(courts)}`}
                                        title={`${venue} ${hour}–${hour + 1}：剩 ${courts} 場`}
                                      >
                                        {courts} 場
                                      </div>
                                    ) : (
                                      <div
                                        className="h-10 rounded-md bg-slate-50"
                                        title={`${venue} ${hour}–${hour + 1}：暫無時段`}
                                      />
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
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
          )
        )}
      </main>
    </div>
  );
}