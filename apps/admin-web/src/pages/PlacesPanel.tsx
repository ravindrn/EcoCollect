import { useEffect, useState, type FormEvent } from 'react';
import type { AdminArea } from '../services/adminApi';
import { locationApi, type ManagedPlace, type PlacePage } from '../services/locationApi';
import './bins.css';

const empty: PlacePage = { items: [], total: 0, page: 1, pageSize: 25 };
const message = (err: unknown) => err instanceof Error ? err.message : 'An unexpected error occurred.';

export function PlacesPanel({ areas, initialArea }: { areas: AdminArea[]; initialArea?: string }) {
  const [areaId, setAreaId] = useState(() => areas.find(a => a.id === initialArea)?.id ?? areas.find(a => a.isActive)?.id ?? areas[0]?.id ?? '');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PlacePage>(empty);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [name, setName] = useState('');
  const [form, setForm] = useState<'new' | ManagedPlace | null>(null);
  const [saving, setSaving] = useState(false);
  const selected = areas.find(a => a.id === areaId);
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  useEffect(() => {
    let ignore = false;
    if (!areaId) return;
    locationApi.list(areaId, page).then(result => {
      if (ignore) return;
      setData(result); setLoadError('');
      const maxPage = Math.max(1, Math.ceil(result.total / result.pageSize));
      if (page > maxPage) setPage(maxPage);
    }).catch(err => { if (!ignore) { setData(empty); setLoadError(message(err)); } })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [areaId, page, refresh]);

  function reload() { setLoading(true); setRefresh(v => v + 1); }
  function changeArea(value: string) {
    setAreaId(value); setPage(1); setData(empty); setLoading(true); setLoadError(''); setNotice(''); setActionError(''); setName(''); setForm(null);
  }
  function openForm(value: 'new' | ManagedPlace) {
    setForm(value); setName(value === 'new' ? '' : value.name); setActionError(''); setNotice('');
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form || !selected || !name.trim() || (form === 'new' && !selected.isActive) || saving) return;
    setSaving(true); setActionError(''); setNotice('');
    try {
      const place = form === 'new' ? await locationApi.create(areaId, name.trim()) : await locationApi.rename(form.id, name.trim());
      setNotice((form === 'new' ? 'Location added: ' : 'Location renamed: ') + place.name);
      setForm(null); setName(''); setPage(1); reload();
    } catch (err) { setActionError(message(err)); }
    finally { setSaving(false); }
  }

  return <section className="bin-admin" aria-label="Road and place management">
    <div className="bin-panel">
      <div className="bin-page-heading">
        <div><h3>Roads &amp; places</h3><p>Register a road or location within an existing area.</p></div>
        <div className="bin-actions">
          <button className="bin-button secondary" onClick={reload} disabled={!selected || loading || saving}>Refresh</button>
          <button className="bin-button" onClick={() => openForm('new')} disabled={!selected?.isActive || saving}>+ Add road / place</button>
        </div>
      </div>
      <div className="bin-form-grid">
        <label className="bin-field">Area
          <select value={areaId} onChange={e => changeArea(e.target.value)} disabled={saving}>
            <option value="">Select area</option>
            {areas.map(area => <option key={area.id} value={area.id}>{area.name}{!area.isActive ? ' (inactive)' : ''}</option>)}
          </select>
        </label>
      </div>
      {!areas.length && <p className="bin-notice">Create an area in the Areas tab first.</p>}
      {selected && !selected.isActive && <p className="bin-notice">Activate this area before adding a new location.</p>}
      {notice && <p className="bin-notice" role="status">{notice}</p>}
      {actionError && <p className="bin-error" role="alert">{actionError}</p>}
      {form && <form onSubmit={save}>
        <h3>{form === 'new' ? 'Add a location' : 'Rename location'}</h3>
        <div className="bin-form-grid">
          <label className="bin-field">Road / place name
            <input value={name} onChange={e => setName(e.target.value)} maxLength={120} required disabled={saving} placeholder="Enter the actual road or place name" />
          </label>
        </div>
        <p className="bin-muted">{form === 'new' ? 'Place names must be unique across all areas. Use a distinct, descriptive name if a road spans multiple areas.' : 'Renaming changes the displayed location name for linked records without moving or deleting them.'}</p>
        <div className="bin-actions">
          <button type="submit" className="bin-button" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save location'}</button>
          <button type="button" className="bin-button secondary" disabled={saving} onClick={() => { setForm(null); setName(''); setActionError(''); }}>Cancel</button>
        </div>
      </form>}
    </div>
    {selected && <section className="bin-panel bin-workspace">
      <div className="bin-table-wrap"><table className="bin-table">
        <thead><tr><th>Road / place</th><th>Registered bins</th><th>Route stops</th><th>Citizens</th><th>Action</th></tr></thead>
        <tbody>
          {loading ? <tr><td colSpan={5}>Loading locations…</td></tr> :
            loadError ? <tr><td colSpan={5} role="alert">{loadError}</td></tr> :
            !data.items.length ? <tr><td colSpan={5}>No locations registered in this area.</td></tr> :
            data.items.map(place => <tr key={place.id}><td><strong>{place.name}</strong></td><td>{place._count.wasteBins}</td><td>{place._count.routeStops}</td><td>{place._count.citizenProfiles}</td>
              <td><button className="bin-button secondary" onClick={() => openForm(place)} disabled={saving}>Rename</button></td></tr>)}
        </tbody>
      </table></div>
      <div className="bin-pagination"><span>{data.total} locations · Page {page} of {pages}</span><div className="bin-actions">
        <button className="bin-button secondary" disabled={page <= 1 || loading || saving} onClick={() => { setLoading(true); setPage(p => p - 1); }}>Previous</button>
        <button className="bin-button secondary" disabled={page >= pages || loading || saving} onClick={() => { setLoading(true); setPage(p => p + 1); }}>Next</button>
      </div></div>
    </section>}
  </section>;
}
