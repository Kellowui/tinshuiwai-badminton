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

const API_URL = '/api/badminton';

function formatDate(dateStr: string) {
  const d = new Date(dateStr + 'T00:00:00');
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return `${dateStr}（${weekdays[d.getDay()]}）`;
}

async function fetchCourtsFromApi(): Promise<Session[]> {
  const res = await fetch(API_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error('無法取得資料');
  const json: Session[] = await res.json();
  return json.filter(
    (item) =>
      TARGET_VENUES.some((v) => item.Venue_Name_TC?.includes(v)) &&
      parseInt(item.Available_Courts || '0', 10) > 0
  );
}

export default function Home() {
  const [data, setData] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedVenue, setSelectedVenue] = useState<string>('全部');
  const [lastUpdated, setLastUpdated] = useState<string>('');

  // 供「重新整理」與「重試」按鈕呼叫
  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filtered = await fetchCourtsFromApi();
      setData(filtered);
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
        const filtered = await fetchCourtsFromApi();
        if (!ignore) {
          setData(filtered);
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
    const timer = setInterval(run, 3 * 60 * 1000);

    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, []);

  const dates = useMemo(() => {
    const set = new Set(data.map((d) => d.Available_Date));
    return Array.from(set).sort();
  }, [data]);

  // 取代原本的第二個 useEffect：若尚未選擇日期或所選日期已無資料，自動取第一個可用日期
  const activeDate = useMemo(() => {
    if (selectedDate && dates.includes(selectedDate)) return selectedDate;
    return dates[0] || '';
  }, [selectedDate, dates]);

  const filtered = useMemo(() => {
    return data
      .filter((d) => {
        if (activeDate && d.Available_Date !== activeDate) return false;
        if (selectedVenue !== '全部' && !d.Venue_Name_TC.includes(selectedVenue))
          return false;
        return true;
      })
      .sort((a, b) => {
        if (a.Venue_Name_TC !== b.Venue_Name_TC)
          return a.Venue_Name_TC.localeCompare(b.Venue_Name_TC, 'zh-HK');
        return a.Session_Start_Time.localeCompare(b.Session_Start_Time);
      });
  }, [data, activeDate, selectedVenue]);

  const groupedByVenue = useMemo(() => {
    const map = new Map<string, Session[]>();
    for (const item of filtered) {
      const key = item.Venue_Name_TC;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return map;
  }, [filtered]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-emerald-50">
      <header className="bg-emerald-700 text-white shadow-lg">
        <div className="max-w-5xl mx-auto px-4 py-5">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            🏸 天水圍羽毛球場空位
          </h1>
          <p className="text-emerald-100 text-sm mt-1">
            實時顯示康文署可租用時段（資料每 5 分鐘更新）
          </p>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 mb-6">
          <div className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[140px]">
              <label className="block text-sm font-medium text-slate-600 mb-1">
                日期
              </label>
              <select
                value={activeDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
              >
                {dates.length === 0 && <option value="">暫無資料</option>}
                {dates.map((d) => (
                  <option key={d} value={d}>
                    {formatDate(d)}
                  </option>
                ))}
              </select>
            </div>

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
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500">
            <p className="text-lg">😔 所選條件暫無可租用時段</p>
            <p className="text-sm mt-2">
              試試換另一天，或到{' '}
              <a
                href="https://www.smartplay.lcsd.gov.hk"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-600 underline"
              >
                康體通
              </a>{' '}
              查詢更多
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {Array.from(groupedByVenue.entries()).map(([venue, sessions]) => {
              const first = sessions[0];
              return (
                <div
                  key={venue}
                  className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden"
                >
                  <div className="bg-slate-50 px-4 py-3 border-b border-slate-200">
                    <h2 className="font-semibold text-slate-800 text-lg">
                      {venue}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {first.Venue_Address_TC} · ☎ {first['Venue_Phone_No.']}
                    </p>
                  </div>
                  <div className="p-4">
                    <div className="flex flex-wrap gap-2">
                      {sessions.map((s, i) => {
                        const courts = parseInt(s.Available_Courts, 10);
                        const isPlenty = courts >= 4;
                        return (
                          <div
                            key={`${s.Session_Start_Time}-${i}`}
                            className={`rounded-lg px-3 py-2 text-sm border ${
                              isPlenty
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                : 'bg-amber-50 border-amber-200 text-amber-900'
                            }`}
                          >
                            <span className="font-medium">
                              {s.Session_Start_Time.slice(0, 5)}–
                              {s.Session_End_Time.slice(0, 5)}
                            </span>
                            <span className="ml-2 text-xs font-semibold">
                              剩 {courts} 場
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}