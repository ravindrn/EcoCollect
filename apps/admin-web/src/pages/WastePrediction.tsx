import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, BarChart, Bar, Legend } from 'recharts';

// Mock Data from your PDF
const dailyForecastData = [
  { date: '28 Oct', kg: 16400 },
  { date: '29 Oct', kg: 17200 },
  { date: '30 Oct', kg: 15900 },
  { date: '31 Oct', kg: 16800 },
  { date: '01 Nov', kg: 17100 },
  { date: '02 Nov', kg: 17400 },
  { date: '03 Nov', kg: 17600 }, // Sum = 118,400
];

const monthlyHistoryData = [
  { month: 'Jan', degradable: 120, nonDegradable: 80 },
  { month: 'Feb', degradable: 130, nonDegradable: 90 },
  { month: 'Mar', degradable: 110, nonDegradable: 85 },
  { month: 'Apr', degradable: 140, nonDegradable: 95 },
  { month: 'May', degradable: 150, nonDegradable: 100 },
];

const actualsData = [
  { date: 'Oct 2025', predicted: 16500, actual: 16800, error: '+300' },
  { date: 'Sep 2025', predicted: 15800, actual: 15500, error: '-300' },
];

export default function WastePrediction() {
  return (
    <div style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '28px', fontWeight: 'bold', marginBottom: '8px' }}>Waste Intelligence</h1>
      <p style={{ color: '#666', marginBottom: '24px' }}>BOPE-PODDALA / Admin Dashboard</p>

      {/* 1. 7-Day Total Forecast */}
      <div style={{ background: '#1e293b', color: 'white', padding: '24px', borderRadius: '12px', marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ fontSize: '20px' }}>Next 7 Days / Total Collected Waste</h2>
          <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#2dd4bf' }}>118,400 kg</div>
        </div>
        <div style={{ width: '100%', height: 300 }}>
          <ResponsiveContainer>
            <LineChart data={dailyForecastData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="date" stroke="#94a3b8" />
              <YAxis stroke="#94a3b8" domain={['dataMin - 1000', 'dataMax + 1000']} />
              <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', border: 'none' }} />
              <Line type="monotone" dataKey="kg" stroke="#2dd4bf" strokeWidth={3} dot={{ r: 6, fill: '#2dd4bf' }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', marginBottom: '24px' }}>
        {/* 2. Monthly Waste Category History */}
        <div style={{ background: 'white', padding: '24px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '16px' }}>Monthly Category History (Loads)</h2>
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer>
              <BarChart data={monthlyHistoryData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <RechartsTooltip />
                <Legend />
                <Bar dataKey="degradable" fill="#14b8a6" name="Degradable" />
                <Bar dataKey="nonDegradable" fill="#3b82f6" name="Non-Degradable" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Forecast vs Actual Table */}
        <div style={{ background: 'white', padding: '24px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '16px' }}>Forecast vs Actual (Monthly)</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ padding: '8px' }}>Month</th>
                <th style={{ padding: '8px' }}>Predicted (kg)</th>
                <th style={{ padding: '8px' }}>Actual (kg)</th>
                <th style={{ padding: '8px' }}>Error</th>
              </tr>
            </thead>
            <tbody>
              {actualsData.map((row, i) => (
                <tr key={i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '8px' }}>{row.date}</td>
                  <td style={{ padding: '8px' }}>{row.predicted.toLocaleString()}</td>
                  <td style={{ padding: '8px' }}>{row.actual.toLocaleString()}</td>
                  <td style={{ padding: '8px', color: row.error.startsWith('+') ? '#16a34a' : '#dc2626' }}>{row.error}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}