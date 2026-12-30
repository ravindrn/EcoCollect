import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getAreasAdmin, type AdminArea } from '../services/adminApi';
import { binApi, issueLabels, wasteLabels, statusLabels, type Bin, type Report, type ReportDetail, type QRLabel, type Page, type Overview, type Place, type WasteType, type Status, type EvidencePhoto } from '../services/binApi';
import './bins.css';

const EMPTY: Page<never> = { items: [], total: 0, page: 1, pageSize: 25 };
const errMsg = (e: unknown) => e instanceof Error ? e.message : 'An unexpected error occurred.';
const date = (s: string) => new Date(s).toLocaleString('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
const statusOptions: Record<Status, Status[]> = { PENDING: ['IN_PROGRESS', 'RESOLVED', 'REJECTED'], IN_PROGRESS: ['RESOLVED', 'REJECTED'], RESOLVED: ['PENDING'], REJECTED: ['PENDING'] };

function StatusPill({ status }: { status: Status }) {
  return <span className={'bin-pill bin-status-' + status.toLowerCase()}>{statusLabels[status]}</span>;
}
function Pagination({ data, page, onChange, disabled }: { data: Page<unknown>; page: number; onChange: (v: number) => void; disabled: boolean }) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return <div className="bin-pagination"><span>{data.total} records · Page {page} of {pages}</span><div className="bin-actions">
    <button className="bin-button secondary" disabled={page <= 1 || disabled} onClick={() => onChange(page - 1)}>Previous</button>
    <button className="bin-button secondary" disabled={page >= pages || disabled} onClick={() => onChange(page + 1)}>Next</button>
  </div></div>;
}

export function SmartBinsPage() {
  const [areas, setAreas] = useState<AdminArea[]>([]);
  const [areasReady, setAreasReady] = useState(false);
  const [areasError, setAreasError] = useState('');
  const [area, setArea] = useState('');
  const [tab, setTab] = useState<'bins' | 'reports'>('reports');
  const [bins, setBins] = useState<Page<Bin>>(EMPTY);
  const [reports, setReports] = useState<Page<Report>>(EMPTY);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [issueFilter, setIssueFilter] = useState('');
  const [binFilter, setBinFilter] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [register, setRegister] = useState(false);
  const [qr, setQr] = useState<QRLabel | null>(null);
  const [detail, setDetail] = useState<ReportDetail | null>(null);

  useEffect(() => {
    let ignore = false;
    getAreasAdmin().then(result => { if (!ignore) { setAreas(result); setAreasReady(true); setAreasError(''); } }).catch(e => { if (!ignore) { setAreasReady(false); setAreasError(errMsg(e)); } });
    return () => { ignore = true; };
  }, [refresh]);
  useEffect(() => {
    let ignore = false;
    const work = tab === 'bins' ? binApi.bins(area, page) : binApi.reports(area, page, statusFilter, issueFilter, binFilter);
    Promise.all([binApi.overview(area), work]).then(([summary, result]) => {
      if (ignore) return;
      setOverview(summary);
      if (tab === 'bins') setBins(result as Page<Bin>);
      else setReports(result as Page<Report>);
      setError('');
      const maxPage = Math.max(1, Math.ceil(result.total / result.pageSize));
      if (page > maxPage) setPage(maxPage);
    }).catch(e => { if (!ignore) { setError(errMsg(e)); setOverview(null); } })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [area, tab, page, statusFilter, issueFilter, binFilter, refresh]);

  // Refresh quietly while the list is visible, without interrupting open forms.
  useEffect(() => {
    if (busy || register || detail || qr) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') setRefresh(value => value + 1);
    }, 30000);
    return () => window.clearInterval(interval);
  }, [busy, register, detail, qr]);

  function reload() { setLoading(true); setRefresh(v => v + 1); }
  function changeArea(value: string) { setLoading(true); setArea(value); setPage(1); setBinFilter(''); setQr(null); setDetail(null); }
  function changeTab(value: 'bins' | 'reports') {
    if (value === tab) return;
    setLoading(true); setTab(value); setPage(1); setBinFilter(''); setQr(null); setDetail(null);
  }
  async function action(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setActionError(''); setNotice('');
    try { await fn(); } catch (e) { setActionError(errMsg(e)); }
    finally { setBusy(false); }
  }
  async function showQR(bin: Bin) {
    setQr(null);
    await action(async () => setQr(await binApi.qr(bin.id)));
  }
  async function showDetail(report: Report) {
    setDetail(null);
    await action(async () => setDetail(await binApi.detail(report.id)));
  }

  return <div className="bin-admin">
    <div className="bin-page-heading">
      <div><h2>Smart Bin Management</h2><p>Register public bins and manage citizen reports by area.</p></div>
      <div className="bin-actions"><Link className="bin-button secondary" to="/areas">Manage areas &amp; places</Link><button className="bin-button secondary" onClick={reload} disabled={loading || busy}>Refresh</button>
        <button className="bin-button" onClick={() => { setRegister(v => !v); setQr(null); setDetail(null); }}>{register ? 'Close registration' : '+ Register bin'}</button></div>
    </div>
    <label className="bin-filter-area"><span>Area</span><select value={area} onChange={e => changeArea(e.target.value)}>
      <option value="">All areas</option>{areas.map(a => <option key={a.id} value={a.id}>{a.name}{!a.isActive ? ' (inactive)' : ''}</option>)}
    </select></label>
    {areasError && <p className="bin-error" role="alert">Could not load areas: {areasError}. Use Refresh to try again.</p>}
    {areasReady && !areas.some(a => a.isActive) && <p className="bin-notice" role="status">No active areas yet. <Link to="/areas">Create or activate an area</Link> before registering a bin.</p>}
    {actionError && <p className="bin-error" role="alert">{actionError}</p>}
    {notice && <p className="bin-notice" role="status">{notice}</p>}
    {register && <RegisterPanel key={area} areas={areas} initialArea={area} busy={busy} onSubmit={data => action(async () => {
      const result = await binApi.register(data);
      setRegister(false); setNotice('Registered ' + result.code + ' in ' + result.area.name + '.');
      setArea(result.area.id); setTab('bins'); setPage(1); setBinFilter(''); reload();
      try { setQr(await binApi.qr(result.id)); } catch (e) { setActionError(errMsg(e)); }
    })}/>}
    <div className="bin-metrics">
      {[
        ['Registered bins', overview?.totalBins, ''],
        ['Active bins', overview?.activeBins, ''],
        ['Pending reports', overview?.statusCounts.PENDING, 'pending'],
        ['In progress', overview?.statusCounts.IN_PROGRESS, 'progress'],
        ['Resolved reports', overview?.statusCounts.RESOLVED, 'resolved'],
      ].map(([label, value, tone]) => <section className={'bin-metric ' + tone} key={label}><span>{label}</span><strong>{loading ? '—' : value ?? '—'}</strong></section>)}
    </div>
    <section className="bin-panel bin-workspace">
      <div className="bin-tabs" aria-label="Bin management sections">
        <button className={tab === 'reports' ? 'active' : ''} aria-pressed={tab === 'reports'} onClick={() => changeTab('reports')}>Issue reports</button>
        <button className={tab === 'bins' ? 'active' : ''} aria-pressed={tab === 'bins'} onClick={() => changeTab('bins')}>Registered bins</button>
      </div>
      {tab === 'reports' && <div className="bin-filters">
        <label>Status<select value={statusFilter} onChange={e => { setLoading(true); setStatusFilter(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Issue<select value={issueFilter} onChange={e => { setLoading(true); setIssueFilter(e.target.value); setPage(1); }}>
          <option value="">All issues</option>{Object.entries(issueLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {binFilter && <button className="bin-button secondary" onClick={() => { setLoading(true); setBinFilter(''); setPage(1); }}>Clear bin filter</button>}
      </div>}
      {error && <div className="bin-error" role="alert">{error} <button className="bin-button secondary" onClick={reload}>Retry</button></div>}
      {loading ? <p role="status" className="bin-empty">Loading {tab === 'bins' ? 'registered bins' : 'reports'}…</p> : !error && (tab === 'bins' ?
        <>
          <div className="bin-table-wrap"><table className="bin-table"><thead><tr><th>Area / location</th><th>Bin code</th><th>Waste type</th><th>Open reports</th><th>State</th><th>Actions</th></tr></thead>
            <tbody>{bins.items.map(bin => <tr key={bin.id}>
              <td><strong>{bin.area.name}</strong><small>{[bin.place?.name, bin.landmark].filter(Boolean).join(' · ')}</small></td>
              <td><b>{bin.code}</b></td><td>{wasteLabels[bin.wasteType]}</td>
              <td><button className="bin-link-button" onClick={() => { setTab('reports'); setBinFilter(bin.id); setStatusFilter(''); setIssueFilter(''); setPage(1); setLoading(true); setQr(null); }}>{bin._count?.reports ?? 0} open · View</button></td>
              <td><span className={'bin-pill ' + (bin.isActive && bin.area.isActive ? 'bin-status-resolved' : 'bin-status-rejected')}>{bin.isActive && bin.area.isActive ? 'Active' : 'Inactive'}</span></td>
              <td><div className="bin-actions"><button className="bin-button secondary" disabled={busy} onClick={() => void showQR(bin)}>QR label</button>
                <button className="bin-button secondary" disabled={busy || (!bin.isActive && !bin.area.isActive)} onClick={() => void action(async () => { await binApi.setActive(bin.id, !bin.isActive); setNotice(bin.code + (bin.isActive ? ' deactivated.' : ' activated.')); reload(); })}>{bin.isActive ? 'Deactivate' : 'Activate'}</button></div></td>
            </tr>)}</tbody></table></div>
          {!bins.items.length && <p className="bin-empty">No bins registered in this area yet.</p>}
          <Pagination data={bins} page={page} onChange={p => { setLoading(true); setPage(p); }} disabled={loading}/>
        </> :
        <>
          <div className="bin-table-wrap"><table className="bin-table"><thead><tr><th>Area / location</th><th>Bin code</th><th>Reported issue</th><th>Received</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{reports.items.map(report => <tr key={report.id}>
              <td><strong>{report.bin.area.name}</strong><small>{[report.bin.place?.name, report.bin.landmark].filter(Boolean).join(' · ')}</small></td>
              <td><b>{report.bin.code}</b></td><td><strong>{issueLabels[report.issueType]}</strong>{report.description && <small className="bin-ellipsis">{report.description}</small>}{!!report._count?.photos && <small className="bin-evidence-count">{report._count.photos} evidence photo{report._count.photos !== 1 ? 's' : ''}</small>}</td>
              <td>{date(report.createdAt)}</td><td><StatusPill status={report.status}/></td>
              <td><button className="bin-button secondary" disabled={busy} onClick={() => void showDetail(report)}>View report</button></td>
            </tr>)}</tbody></table></div>
          {!reports.items.length && <p className="bin-empty">No reports match the selected filters.</p>}
          <Pagination data={reports} page={page} onChange={p => { setLoading(true); setPage(p); }} disabled={loading}/>
        </>)}
    </section>
    {detail && <ReportPanel key={detail.id + detail.status} detail={detail} busy={busy} onClose={() => setDetail(null)} onUpdate={(status, remarks) => action(async () => {
      const updated = await binApi.setStatus(detail.id, detail.status, status, remarks);
      setDetail(updated); setNotice('Report status updated.'); reload();
    })}/>}
    {qr && <section className="bin-panel">
      <div className="bin-page-heading"><h3>Printable QR label</h3><button className="bin-button secondary" onClick={() => setQr(null)}>Close</button></div>
      <div className="bin-print-label"><strong className="bin-print-brand">EcoCollect</strong><h2>Report a bin issue</h2>
        <img src={qr.qrImage} alt={'QR code for ' + qr.code}/><b>{qr.area} · {qr.code}</b>
        <p>{[qr.place, qr.landmark].filter(Boolean).join(' · ')}</p><p>Scan to report · No app needed</p>
        <small>{new URL(qr.url).host}</small></div>
      <p className="bin-muted bin-wrap">{qr.url}</p>
      <div className="bin-actions"><a className="bin-button secondary" href={qr.qrImage} download={qr.code + '-qr.png'}>Download QR PNG</a>
        <button className="bin-button" onClick={() => window.print()}>Print label</button>
        <a className="bin-button secondary" href={qr.url} target="_blank" rel="noopener noreferrer">Open report page</a></div>
    </section>}
  </div>;
}

function RegisterPanel({ areas, initialArea, busy, onSubmit }: { areas: AdminArea[]; initialArea: string; busy: boolean; onSubmit: (data: Parameters<typeof binApi.register>[0]) => Promise<void> }) {
  const [areaId, setAreaId] = useState(areas.find(a => a.id === initialArea && a.isActive)?.id ?? '');
  const [places, setPlaces] = useState<Place[]>([]);
  const [placeId, setPlaceId] = useState('');
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeRefresh, setPlaceRefresh] = useState(0);
  const [landmark, setLandmark] = useState('');
  const [wasteType, setWasteType] = useState<WasteType>('GENERAL');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [message, setMessage] = useState('');
  const [placeError, setPlaceError] = useState('');
  useEffect(() => {
    let ignore = false;
    if (!areaId) return;
    const timer = window.setTimeout(() => {
      binApi.places(areaId, placeQuery.trim()).then(result => { if (!ignore) { setPlaces(result); setPlaceError(''); } })
        .catch(() => { if (!ignore) { setPlaces([]); setPlaceError('Could not load places. You can use the landmark field.'); } });
    }, 250);
    return () => { ignore = true; window.clearTimeout(timer); };
  }, [areaId, placeQuery, placeRefresh]);
  function submit(e: FormEvent) {
    e.preventDefault(); setMessage('');
    if (!!lat.trim() !== !!lon.trim()) { setMessage('Provide both GPS coordinates or leave both blank.'); return; }
    void onSubmit({ areaId, ...(placeId ? { placeId } : {}), landmark: landmark.trim(), wasteType, ...(lat.trim() ? { latitude: Number(lat), longitude: Number(lon) } : {}) });
  }
  return <form className="bin-panel" onSubmit={submit}>
    <h3>Register a physical bin</h3>
    <div className="bin-form-grid">
      <label className="bin-field">Area<select required value={areaId} disabled={busy} onChange={e => { setAreaId(e.target.value); setPlaces([]); setPlaceId(''); setPlaceQuery(''); setPlaceError(''); }}><option value="">Select area</option>
        {areas.filter(a => a.isActive).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label className="bin-field">Find road / place<input value={placeQuery} onChange={e => { setPlaceQuery(e.target.value); setPlaces([]); setPlaceId(''); }} maxLength={100} placeholder="Search by name" disabled={!areaId || busy}/></label>
      <label className="bin-field">Road / place (optional)<select value={placeId} onChange={e => setPlaceId(e.target.value)} disabled={!areaId || busy}><option value="">No registered place</option>
        {places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="bin-field">Landmark<input required maxLength={160} value={landmark} onChange={e => setLandmark(e.target.value)} placeholder="e.g. Near council office" disabled={busy}/></label>
      <label className="bin-field">Waste type<select value={wasteType} onChange={e => setWasteType(e.target.value as WasteType)} disabled={busy}>
        {Object.entries(wasteLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="bin-field">Latitude (optional)<input type="number" step="any" min={-90} max={90} value={lat} onChange={e => setLat(e.target.value)} disabled={busy}/></label>
      <label className="bin-field">Longitude (optional)<input type="number" step="any" min={-180} max={180} value={lon} onChange={e => setLon(e.target.value)} disabled={busy}/></label>
    </div>
    {areaId && <div className="bin-actions"><Link className="bin-button secondary" to={"/areas?tab=places&areaId=" + encodeURIComponent(areaId)} target="_blank" rel="noopener noreferrer">Manage locations (new tab)</Link><button type="button" className="bin-button secondary" disabled={busy} onClick={() => { setPlaceId(''); setPlaces([]); setPlaceRefresh(v => v + 1); }}>Reload places</button></div>}
    {placeError && <p className="bin-muted">{placeError}</p>}
    {message && <p className="bin-error" role="alert">{message}</p>}
    <button className="bin-button" disabled={busy || !areaId || !landmark.trim()}>{busy ? 'Saving…' : 'Register & generate QR'}</button>
  </form>;
}

function ReportPanel({ detail, busy, onClose, onUpdate }: { detail: ReportDetail; busy: boolean; onClose: () => void; onUpdate: (status: Status, remarks: string) => Promise<void> }) {
  const [next, setNext] = useState<Status | ''>('');
  const [remarks, setRemarks] = useState('');
  return <section className="bin-panel bin-report-panel">
    <div className="bin-page-heading"><div><h3>{issueLabels[detail.issueType]}</h3><p>{detail.bin.area.name} · {detail.bin.code} · {detail.bin.landmark}</p></div><div className="bin-actions"><StatusPill status={detail.status}/><button className="bin-button secondary" onClick={onClose}>Close</button></div></div>
    <p className="bin-wrap">{detail.description || 'No additional details provided.'}</p><p className="bin-muted">Received {date(detail.createdAt)} · Anonymous public report</p>
    <div className="bin-evidence-section">
      <h4>Photo evidence ({detail.photos?.length ?? 0})</h4>
      {!!detail.photos?.length ? <><p className="bin-muted">Citizen-submitted images. Verify the report before taking action.</p>
        <div className="bin-admin-photo-grid">{detail.photos.map(photo => <EvidenceImage key={photo.id} reportId={detail.id} photo={photo}/>)}</div></> : <p className="bin-muted">No photos attached.</p>}
    </div>
    <form className="bin-status-form" onSubmit={e => { e.preventDefault(); if (next) void onUpdate(next, remarks.trim()); }}>
      <label className="bin-field">Update status<select required value={next} onChange={e => setNext(e.target.value as Status)} disabled={busy}><option value="">Select next status</option>
        {statusOptions[detail.status].map(s => <option key={s} value={s}>{s === 'PENDING' ? 'Reopen' : statusLabels[s]}</option>)}</select></label>
      <label className="bin-field">Remarks {next === 'PENDING' || next === 'REJECTED' ? '(required)' : '(optional)'}<textarea rows={2} value={remarks} maxLength={500} onChange={e => setRemarks(e.target.value)} required={next === 'PENDING' || next === 'REJECTED'} disabled={busy}/></label>
      <button className="bin-button" disabled={!next || busy || ((next === 'PENDING' || next === 'REJECTED') && !remarks.trim())}>{busy ? 'Saving…' : 'Save status'}</button>
    </form>
    <h4>Report history</h4>
    <ol className="bin-timeline">{detail.history.map(entry => <li key={entry.id}><strong>{entry.previousStatus ? statusLabels[entry.previousStatus] + ' → ' : 'Report submitted · '}{statusLabels[entry.newStatus]}</strong><small>{date(entry.changedAt)}</small>{entry.remarks && <p className="bin-wrap">{entry.remarks}</p>}</li>)}</ol>
  </section>;
}


function EvidenceImage({ reportId, photo }: { reportId: string; photo: EvidencePhoto }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let ignore = false;
    let objectUrl = '';
    binApi.photo(reportId, photo.id, controller.signal).then(blob => {
      if (ignore) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(err => { if (!ignore) setError(errMsg(err)); });
    return () => { ignore = true; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [reportId, photo.id, retry]);
  return <figure className="bin-admin-evidence">
    {url ? <a href={url} target="_blank" rel="noopener noreferrer" aria-label={'Open evidence photo ' + (photo.position + 1) + ' at full size'}>
      <img src={url} alt={'Citizen-submitted evidence photo ' + (photo.position + 1)} />
      <span>Open full image</span>
    </a> : error ? <div className="bin-photo-unavailable"><p role="alert">{error}</p><button className="bin-button secondary" onClick={() => { setError(''); setRetry(v => v + 1); }}>Retry</button></div>
      : <div className="bin-photo-unavailable" role="status">Loading image…</div>}
    <figcaption>Photo {photo.position + 1} · {photo.width} × {photo.height}</figcaption>
  </figure>;
}
