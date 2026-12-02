import { useEffect, useRef, useState } from 'react';
import { api } from '../services/http';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, BarChart, Bar, Legend } from 'recharts';

type DailyPrediction = { date: string; predicted_kg: number };
type MonthlyRow = { series: string; forecast_loads: number; forecast_month: string };
type HistoryRow = { month: string; monthKey?: string; degradable?: number; nonDegradable?: number; forecastDegradable?: number; forecastNonDegradable?: number };
type RefreshResult = { status: string; forecast_month?: string };
type SaveResult = { success: boolean; forecastRefresh?: RefreshResult };
type ForecastMeta = { forecast_is_current: boolean; warnings: string[]; version_status: string };
type Envelope<T> = { success: boolean; data: T; meta: ForecastMeta };
type Accuracy = { status: string; matched_days: number; metrics: { MAE_kg: number | null; RMSE_kg: number | null; WAPE_percent: number | null } };
const auth = { auth: true };
const validLoad = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const monthLabel = (month: string) => {
  const [year, number] = month.split('-').map(Number);
  return new Date(year, number - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
};
const validMonth = (month: unknown): month is string => typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);

const theme = {
  bg: '#f8fafc',
  cardBg: '#ffffff',
  textMain: '#0f172a',
  textMuted: '#64748b',
  teal: '#14b8a6',
  orange: '#f97316',
  tealLight: '#5eead4', 
  orangeLight: '#fdba74',
  border: '#e2e8f0',
};

export default function WastePrediction() {
  const [historyRows, setHistoryRows] = useState<HistoryRow[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [accuracy, setAccuracy] = useState<Accuracy | null>(null);
  const currentYear = new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone: 'Asia/Colombo' }).format(new Date());
  const [dailyData, setDailyData] = useState<DailyPrediction[]>([]);
  const [monthlyData, setMonthlyData] = useState<HistoryRow[]>([]);
  const [totalKg, setTotalKg] = useState<number | null>(null);
  const [nextMonthDeg, setNextMonthDeg] = useState<number | null>(null);
  const [nextMonthNonDeg, setNextMonthNonDeg] = useState<number | null>(null);
  const [forecastMonth, setForecastMonth] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [issues, setIssues] = useState<string[]>([]);
  const [inputMonth, setInputMonth] = useState('');
  const [inputDeg, setInputDeg] = useState('');
  const [inputNonDeg, setInputNonDeg] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  async function loadDashboard(expectedMonth?: string, hideMonthly = false) {
    const [daily, monthly, history, accuracyResult] = await Promise.allSettled([
      api.get<Envelope<DailyPrediction[]>>('/admin/waste/forecast/daily', { ...auth, rawResponse: true }),
      api.get<Envelope<MonthlyRow[]>>('/admin/waste/forecast/monthly', { ...auth, rawResponse: true }),
      api.get<HistoryRow[]>('/admin/waste/history', auth),
      api.get<Accuracy>('/admin/waste/forecast/accuracy', auth),
    ]);
    const errors: string[] = [];
    setAccuracy(accuracyResult.status === 'fulfilled' ? accuracyResult.value : null);
    if (daily.status === 'fulfilled' && Array.isArray(daily.value.data) && daily.value.data.length === 7 && daily.value.data.every(row => row && typeof row.date === 'string' && validLoad(row.predicted_kg))) {
      setDailyData(daily.value.data);
      setTotalKg(daily.value.data.reduce((sum, row) => sum + row.predicted_kg, 0));
    } else {
      setDailyData([]);
      setTotalKg(null);
      errors.push('Daily forecast unavailable.');
    }
    const actuals = history.status === 'fulfilled' && Array.isArray(history.value) ? history.value : [];
    setHistoryRows(actuals);
    const combined: HistoryRow[] = Array.from({ length: 12 }, (_, i) => {
      const monthKey = `${currentYear}-${String(i + 1).padStart(2, '0')}`;
      return actuals.find(row => row.monthKey === monthKey) ?? { month: monthLabel(monthKey), monthKey };
    });
    if (history.status === 'rejected' || !Array.isArray(history.value)) errors.push('Monthly history unavailable.');
    const rows = monthly.status === 'fulfilled' && Array.isArray(monthly.value.data) ? monthly.value.data : [];
    const deg = rows.find(row => row?.series === 'deg_loads');
    const nondeg = rows.find(row => row?.series === 'nondeg_loads');
    const usable = !hideMonthly && monthly.status === 'fulfilled' && monthly.value.meta?.forecast_is_current === true && rows.length === 2 && deg && nondeg && validMonth(deg.forecast_month) && deg.forecast_month === nondeg.forecast_month && validLoad(deg.forecast_loads) && validLoad(nondeg.forecast_loads) && (!expectedMonth || deg.forecast_month === expectedMonth);
    if (usable && deg && nondeg) {
      setForecastMonth(deg.forecast_month);
      setNextMonthDeg(deg.forecast_loads);
      setNextMonthNonDeg(nondeg.forecast_loads);
      const slot = combined.find(row => row.monthKey === deg.forecast_month);
      if (slot && slot.degradable === undefined && slot.nonDegradable === undefined) {
        slot.forecastDegradable = deg.forecast_loads;
        slot.forecastNonDegradable = nondeg.forecast_loads;
      }
    } else {
      setForecastMonth(null);
      setNextMonthDeg(null);
      setNextMonthNonDeg(null);
      errors.push('Monthly forecast unavailable or refresh unconfirmed.');
    }
    setMonthlyData(combined);
    setCanRetry(!usable);
    setIssues(errors);
    return Boolean(usable);
  }

  useEffect(() => {
    void loadDashboard().finally(() => setLoading(false));
  }, []);

  const handleSubmitActuals = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    const degradableLoads = Number(inputDeg);
    const nonDegradableLoads = Number(inputNonDeg);
    if (!validMonth(inputMonth) || !inputDeg.trim() || !inputNonDeg.trim() || !validLoad(degradableLoads) || !validLoad(nonDegradableLoads)) {
      setNotice({ kind: 'error', message: 'Enter a valid month and nonnegative loads.' });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    let saved = false;
    try {
      const result = editing
        ? await api.patch<SaveResult>(`/admin/waste/actuals/${editing}`, { degradableLoads, nonDegradableLoads }, { ...auth, rawResponse: true })
        : await api.post<SaveResult>('/admin/waste/actuals', { month: inputMonth, degradableLoads, nonDegradableLoads }, { ...auth, rawResponse: true });
      if (result?.success !== true) throw new Error('Save not confirmed');
      saved = true;
      setEditing(null); setInputMonth(''); setInputDeg(''); setInputNonDeg('');
      const refresh = result.forecastRefresh;
      const completed = refresh?.status === 'completed' && validMonth(refresh.forecast_month);
      const displayed = await loadDashboard(completed ? refresh.forecast_month : undefined, !completed);
      setCanRetry(!displayed);
      setNotice(displayed ? { kind: 'success', message: `Actual records saved. ${monthLabel(refresh!.forecast_month!)} forecast updated.` } : { kind: 'warning', message: 'Actual records saved, but the updated forecast could not be confirmed or displayed. Retry forecasting without saving again.' });
    } catch {
      setCanRetry(true);
      setNotice({ kind: 'warning', message: saved ? 'Records saved, but dashboard refresh failed.' : 'Save could not be confirmed. Check monthly history before submitting again.' });
      await loadDashboard(undefined, true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  async function retryForecast() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result = await api.post<{ forecast_month: string }>('/admin/waste/forecast/monthly/refresh', undefined, auth);
      if (!validMonth(result?.forecast_month)) throw new Error('Invalid forecast response');
      const displayed = await loadDashboard(result.forecast_month);
      setCanRetry(!displayed);
      setNotice(displayed ? { kind: 'success', message: `${monthLabel(result.forecast_month)} forecast updated.` } : { kind: 'warning', message: 'Forecast completed but could not be displayed.' });
    } catch {
      await loadDashboard(undefined, true);
      setCanRetry(true);
      setNotice({ kind: 'warning', message: 'Forecast refresh could not be confirmed. No additional actual records were submitted.' });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (loading) return <div style={{ padding: 40, color: theme.textMain }}>Loading AI Data...</div>;

  return (
    <div style={{ padding: '30px', fontFamily: 'sans-serif', color: theme.textMain }}>
      
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: 'bold', margin: 0 }}>Waste Intelligence</h1>
          <p style={{ color: theme.textMuted, margin: '5px 0 0 0', fontSize: '14px' }}>BOPE-PODDALA / Admin Dashboard</p>
        </div>
      </div>

      {issues.length > 0 && <div role="status" style={{ color: '#92400e', marginBottom: 16 }}>{issues.join(' ')}</div>}
      {/* Top Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px', marginBottom: '24px' }}>
        <div style={{ background: theme.cardBg, padding: '20px', borderRadius: '12px', border: `1px solid ${theme.border}`, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <h3 style={{ color: theme.textMuted, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px', margin: '0 0 10px 0' }}>7-Day Total</h3>
          <div style={{ fontSize: '32px', fontWeight: 'bold', color: theme.textMain }}>{totalKg === null ? 'Unavailable' : totalKg.toLocaleString()} <span style={{fontSize: '18px', color: theme.textMuted}}>kg</span></div>
          <p style={{ color: theme.textMuted, fontSize: '12px', margin: '5px 0 0 0' }}>Predicted collection</p>
        </div>
        <div style={{ background: theme.cardBg, padding: '20px', borderRadius: '12px', border: `1px solid ${theme.border}`, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <h3 style={{ color: theme.textMuted, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px', margin: '0 0 10px 0' }}>{forecastMonth ? monthLabel(forecastMonth) : 'Monthly forecast'} / Degradable</h3>
          <div style={{ fontSize: '32px', fontWeight: 'bold', color: theme.teal }}>{nextMonthDeg ?? 'Unavailable'} <span style={{fontSize: '18px', color: theme.textMuted}}>loads</span></div>
          <p style={{ color: theme.textMuted, fontSize: '12px', margin: '5px 0 0 0' }}>Monthly forecast</p>
        </div>
        <div style={{ background: theme.cardBg, padding: '20px', borderRadius: '12px', border: `1px solid ${theme.border}`, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <h3 style={{ color: theme.textMuted, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px', margin: '0 0 10px 0' }}>{forecastMonth ? monthLabel(forecastMonth) : 'Monthly forecast'} / Non-Degradable</h3>
          <div style={{ fontSize: '32px', fontWeight: 'bold', color: theme.orange }}>{nextMonthNonDeg ?? 'Unavailable'} <span style={{fontSize: '18px', color: theme.textMuted}}>loads</span></div>
          <p style={{ color: theme.textMuted, fontSize: '12px', margin: '5px 0 0 0' }}>Monthly forecast</p>
        </div>
      </div>

      {/* Charts Row - STACKED */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '24px', marginBottom: '24px' }}>
        
        {/* Line Chart */}
        <div style={{ background: theme.cardBg, padding: '20px', borderRadius: '12px', border: `1px solid ${theme.border}`, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 'bold', margin: '0 0 5px 0' }}>7-Day Waste Collection Forecast</h3>
          <p style={{ color: theme.textMuted, fontSize: '12px', margin: '0 0 20px 0' }}>Prototype forecast (kg) — synthetic data, not operationally validated</p>
          
          <div style={{ width: '100%', height: 350 }}>
            <ResponsiveContainer>
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke={theme.border} vertical={false} />
                <XAxis dataKey="date" stroke={theme.textMuted} tick={{fill: theme.textMuted, fontSize: 12}} tickLine={false} />
                <YAxis stroke={theme.textMuted} tick={{fill: theme.textMuted, fontSize: 12}} tickFormatter={(val) => `${val/1000}k`} domain={['auto', 'auto']} tickLine={false} />
                <RechartsTooltip contentStyle={{ backgroundColor: 'white', border: `1px solid ${theme.border}`, color: theme.textMain, borderRadius: '8px' }} formatter={(value) => [`${value} kg`, 'Predicted']} />
                <Line type="monotone" dataKey="predicted_kg" stroke={theme.teal} strokeWidth={3} dot={{ r: 5, fill: theme.teal, strokeWidth: 0 }} activeDot={{ r: 7 }}/>
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div style={{ marginTop: '15px', color: theme.teal, fontSize: '13px', fontWeight: 'bold' }}>
            SUM OF 7 DAILY FORECASTS = {totalKg === null ? 'Unavailable' : totalKg.toLocaleString()} kg
          </div>
        </div>

        {/* Bar Chart */}
        <div style={{ background: theme.cardBg, padding: '20px', borderRadius: '12px', border: `1px solid ${theme.border}`, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 'bold', margin: '0 0 5px 0' }}>Monthly History + Forecast — {currentYear}</h3>
          <p style={{ color: theme.textMuted, fontSize: '12px', margin: '0 0 20px 0' }}>Solid = Actuals | Faded = AI Forecast</p>
          
          <div style={{ width: '100%', height: 350 }}>
            <ResponsiveContainer>
              <BarChart data={monthlyData} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke={theme.border} vertical={false} />
                <XAxis dataKey="month" stroke={theme.textMuted} tick={{fill: theme.textMuted, fontSize: 12}} tickLine={false} axisLine={false} />
                <YAxis stroke={theme.textMuted} tick={{fill: theme.textMuted, fontSize: 12}} tickLine={false} axisLine={false} />
                <RechartsTooltip contentStyle={{ backgroundColor: 'white', border: `1px solid ${theme.border}`, color: theme.textMain, borderRadius: '8px' }} cursor={{fill: 'rgba(0,0,0,0.03)'}} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                
                <Bar dataKey="degradable" fill={theme.teal} name="Actual Degradable" radius={[4, 4, 0, 0]} />
                <Bar dataKey="nonDegradable" fill={theme.orange} name="Actual Non-Degradable" radius={[4, 4, 0, 0]} />
                <Bar dataKey="forecastDegradable" fill={theme.tealLight} name="Forecast Degradable" radius={[4, 4, 0, 0]} />
                <Bar dataKey="forecastNonDegradable" fill={theme.orangeLight} name="Forecast Non-Degradable" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* How Dashboard Updates */}
      <div style={{ background: theme.cardBg, padding: '20px', borderRadius: '12px', border: `1px solid ${theme.border}`, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 'bold', margin: '0 0 20px 0' }}>How The Dashboard Updates</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px' }}>
          <div>
            <div style={{ color: theme.teal, fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>01 FORECAST</div>
            <div style={{ color: theme.textMain, fontSize: '13px', marginBottom: '5px' }}>Save next month's predicted loads</div>
          </div>
          <div>
            <div style={{ color: theme.teal, fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>02 RECEIVE ACTUAL</div>
            <div style={{ color: theme.textMain, fontSize: '13px', marginBottom: '5px' }}>Admin submits verified month-end records</div>
          </div>
          <div>
            <div style={{ color: theme.teal, fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>03 EVALUATE + UPDATE</div>
            <div style={{ color: theme.textMain, fontSize: '13px', marginBottom: '5px' }}>Evaluate available history and refresh the forecast</div>
          </div>
        </div>
      </div>

      {/* Admin Input Form */}
      <div style={{ background: theme.cardBg, padding: '20px', borderRadius: '12px', border: `1px solid ${theme.border}`, boxShadow: '0 1px 3px rgba(0,0,0,0.05)', marginTop: '24px' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 'bold', margin: '0 0 5px 0' }}>{editing ? `Edit ${monthLabel(editing)} Actuals` : 'Submit Verified Month-End Actuals'}</h3>
        <p style={{ color: theme.textMuted, fontSize: '12px', margin: '0 0 20px 0' }}>Enter verified recorded loads to refresh the monthly forecast.</p>
        
        <form id="actuals-form" onSubmit={handleSubmitActuals} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: '15px', alignItems: 'end' }}>
          
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: theme.textMuted, marginBottom: '5px' }}>Month</label>
            <input 
              type="month" 
              required
              disabled={busy || editing !== null}
              value={inputMonth}
              onChange={(e) => setInputMonth(e.target.value)}
              style={{ width: '100%', padding: '10px', borderRadius: '6px', border: `1px solid ${theme.border}`, outline: 'none', fontFamily: 'inherit' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: theme.textMuted, marginBottom: '5px' }}>Degradable Loads</label>
            <input 
              type="number" 
              step="any"
              min="0"
              required
              disabled={busy}
              placeholder="e.g. 55.5"
              value={inputDeg}
              onChange={(e) => setInputDeg(e.target.value)}
              style={{ width: '100%', padding: '10px', borderRadius: '6px', border: `1px solid ${theme.border}`, outline: 'none' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: theme.textMuted, marginBottom: '5px' }}>Non-Degradable Loads</label>
            <input 
              type="number" 
              step="any"
              min="0"
              required
              disabled={busy}
              placeholder="e.g. 32.3"
              value={inputNonDeg}
              onChange={(e) => setInputNonDeg(e.target.value)}
              style={{ width: '100%', padding: '10px', borderRadius: '6px', border: `1px solid ${theme.border}`, outline: 'none' }}
            />
          </div>

          <button 
            type="submit"
            disabled={busy} 
            style={{ background: theme.teal, color: 'white', padding: '10px 20px', borderRadius: '6px', border: 'none', fontWeight: 'bold', cursor: 'pointer', height:'42px' }}
          >
            {busy ? 'Processing...' : editing ? 'Save Changes' : 'Save Actuals'}
          </button>
        </form>

        {editing && <button type="button" disabled={busy} onClick={() => { setEditing(null); setInputMonth(''); setInputDeg(''); setInputNonDeg(''); }} style={{ marginTop: 12 }}>Cancel edit</button>}
        {busy && <p role="status">Please wait while the request and dashboard refresh complete.</p>}
        {notice && <div role="status" style={{ marginTop: 15, fontSize: 14, fontWeight: 'bold', color: notice.kind === 'success' ? '#16a34a' : notice.kind === 'warning' ? '#92400e' : '#dc2626' }}>{notice.message}</div>}
        {canRetry && <button type="button" disabled={busy} onClick={() => void retryForecast()} style={{ marginTop: 12, padding: '10px 20px', borderRadius: 6, border:`1px solid ${theme.border}`, cursor: 'pointer' }}>Retry forecast only</button>}
      </div>
      <div style={{ background: theme.cardBg, padding: 20, borderRadius: 12, border: `1px solid ${theme.border}`, marginTop: 24 }}>
        <h3>Historical Records</h3>
        <p style={{ color: theme.textMuted }}>All confirmed months are available for editing.</p>
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead><tr><th>Month</th><th>Degradable loads</th><th>Non-degradable loads</th><th>Action</th></tr></thead>
          <tbody>{historyRows.map(row => <tr key={row.monthKey} style={{ borderTop: `1px solid ${theme.border}` }}>
            <td style={{ padding: 10 }}>{row.month}</td><td>{row.degradable}</td><td>{row.nonDegradable}</td>
            <td><button type="button" disabled={busy || !validMonth(row.monthKey)} onClick={() => {
              if (!validMonth(row.monthKey)) return;
              setEditing(row.monthKey); setInputMonth(row.monthKey); setInputDeg(String(row.degradable ?? '')); setInputNonDeg(String(row.nonDegradable ?? '')); setNotice(null);
              document.getElementById('actuals-form')?.scrollIntoView({ behavior: 'smooth' });
            }}>Edit</button></td>
          </tr>)}</tbody>
        </table></div>
      </div>
      <div style={{ background: theme.cardBg, padding: 20, borderRadius: 12, border: `1px solid ${theme.border}`, marginTop: 24 }}>
        <h3>Daily Forecast Accuracy</h3>
        {!accuracy ? <p>Accuracy monitoring unavailable.</p> : accuracy.status === 'insufficient_data' ? <p>Insufficient eligible actual collection data to evaluate accuracy.</p> : <p>Matched days: {accuracy.matched_days} | MAE: {accuracy.metrics.MAE_kg ?? 'N/A'} kg | RMSE: {accuracy.metrics.RMSE_kg ?? 'N/A'} kg | WAPE: {accuracy.metrics.WAPE_percent === null ? 'N/A' : `${accuracy.metrics.WAPE_percent}%`}</p>}
      </div>
    </div>
  );
}
