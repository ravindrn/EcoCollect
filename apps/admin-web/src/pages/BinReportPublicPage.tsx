import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { binApi, issueLabels, wasteLabels, type Issue, type PublicBin } from '../services/binApi';
import { MAX_PHOTOS, prepareBinPhoto } from '../services/prepareBinPhoto';
import './bins.css';

export function BinReportPublicPage() {
  const { publicId = '' } = useParams();
  return <ReportForm key={publicId} publicId={publicId} />;
}
function ReportForm({ publicId }: { publicId: string }) {
  const [bin, setBin] = useState<PublicBin | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [issue, setIssue] = useState<Issue | ''>('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const liveUrls = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const urls = liveUrls.current;
    return () => { alive.current = false; urls.forEach(url => URL.revokeObjectURL(url)); urls.clear(); };
  }, []);

  async function addPhotos(files: File[]) {
    if (preparing || submitting || !files.length) return;
    setPhotoError('');
    const remaining = MAX_PHOTOS - photos.length;
    if (files.length > remaining) { setPhotoError('You can attach up to 3 photos in total.'); return; }
    setPreparing(true);
    const prepared: { file: File; url: string }[] = [];
    const errors: string[] = [];
    for (const source of files) {
      try {
        const file = await prepareBinPhoto(source);
        if (!alive.current) return;
        const url = URL.createObjectURL(file);
        liveUrls.current.add(url);
        prepared.push({ file, url });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Could not prepare this photo.');
      }
    }
    if (alive.current) {
      setPhotos(existing => [...existing, ...prepared]);
      setPhotoError(errors.join(' '));
      setPreparing(false);
    }
  }
  function removePhoto(url: string) {
    URL.revokeObjectURL(url);
    liveUrls.current.delete(url);
    setPhotos(existing => existing.filter(photo => photo.url !== url));
    setPhotoError('');
  }

  useEffect(() => {
    let ignore = false;
    binApi.publicBin(publicId).then(value => { if (!ignore) setBin(value); })
      .catch((err: unknown) => { if (!ignore) setLoadError(err instanceof Error ? err.message : 'Unable to load this bin.'); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [publicId, retry]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!issue || submitting || preparing || !bin) return;
    if (issue === 'OTHER' && !description.trim()) { setError('Please describe the issue.'); return; }
    setSubmitting(true);
    setError('');
    try {
      const result = await binApi.submit(publicId, issue, description.trim(), photos.map(photo => photo.file));
      liveUrls.current.forEach(url => URL.revokeObjectURL(url));
      liveUrls.current.clear();
      setPhotos([]);
      setReceipt(result.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit the report.');
    } finally { setSubmitting(false); }
  }
  return (
    <main className="bin-public">
      <div className="bin-public-wrap">
        <header className="bin-public-brand"><span className="bin-logo" aria-hidden="true">♻</span><b>EcoCollect</b></header>
        {loading ? <section className="bin-panel" role="status">Checking bin information…</section>
          : loadError || !bin ? <section className="bin-panel"><h1>Bin unavailable</h1><p role="alert">{loadError || 'This bin is not registered.'}</p><button className="bin-button" onClick={() => { setLoading(true); setLoadError(''); setRetry(v => v + 1); }}>Try again</button></section>
          : receipt ? <section className="bin-panel bin-success" aria-live="polite">
            <span className="bin-success-symbol" aria-hidden="true">✓</span>
            <h1>Report received</h1>
            <p>Your report for <strong>{bin.code}</strong> in {bin.area.name} has been submitted to the council for review.</p>
            <div className="bin-receipt"><span>Reference</span><code>{receipt}</code></div>
            <p className="bin-muted">Thank you for helping keep your area clean.</p>
          </section>
          : <>
            <section className="bin-panel bin-public-location">
              <span className="bin-kicker">REGISTERED WASTE BIN</span>
              <h1>{bin.area.name}</h1>
              <div className="bin-location-info"><strong>{bin.code}</strong><span className="bin-pill">{wasteLabels[bin.wasteType]}</span></div>
              <p>{[bin.place?.name, bin.landmark].filter(Boolean).join(' · ')}</p>
            </section>
            <form className="bin-panel bin-public-form" onSubmit={submit}>
              <h2>Report a problem</h2>
              <fieldset className="bin-issues">
                <legend>What is the issue?</legend>
                {(Object.keys(issueLabels) as Issue[]).map(value => <label key={value} className={'bin-issue' + (issue === value ? ' selected' : '')}>
                  <input type="radio" name="issue" value={value} checked={issue === value} onChange={() => setIssue(value)} required disabled={submitting}/>
                  <span>{issueLabels[value]}</span>
                </label>)}
              </fieldset>
              <label className="bin-field">Additional details {issue === 'OTHER' ? '(required)' : '(optional)'}
                <textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} required={issue === 'OTHER'} rows={4} disabled={submitting} placeholder="Describe the bin problem. Do not include personal details." />
              </label>
              <section className="bin-photo-field" aria-label="Optional photo evidence">
                <div className="bin-photo-heading"><strong>Photo evidence (optional)</strong><span>{photos.length}/{MAX_PHOTOS}</span></div>
                <p className="bin-small bin-photo-hint">Show the bin or the issue. Avoid faces, vehicle plates and private details. Stay at a safe distance.</p>
                <div className="bin-actions bin-photo-actions">
                  <label className={'bin-button secondary bin-file-control' + (submitting || preparing || photos.length >= MAX_PHOTOS ? ' disabled' : '')}>
                    Take a photo
                    <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={submitting || preparing || photos.length >= MAX_PHOTOS} onChange={e => {
                      const selected = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      void addPhotos(selected);
                    }}/>
                  </label>
                  <label className={'bin-button secondary bin-file-control' + (submitting || preparing || photos.length >= MAX_PHOTOS ? ' disabled' : '')}>
                    Choose photos
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={submitting || preparing || photos.length >= MAX_PHOTOS} onChange={e => {
                      const selected = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      void addPhotos(selected);
                    }}/>
                  </label>
                </div>
                {!!photos.length && <div className="bin-photo-grid">{photos.map((photo, i) => <div className="bin-photo-preview" key={photo.url}>
                  <img src={photo.url} alt={'Selected bin photo ' + (i + 1)}/>
                  <button type="button" className="bin-photo-remove" aria-label={'Remove photo ' + (i + 1)} disabled={submitting || preparing} onClick={() => removePhoto(photo.url)}>Remove</button>
                </div>)}</div>}
                {preparing && <p role="status" className="bin-muted">Preparing photos…</p>}
                {photoError && <p role="alert" className="bin-error">{photoError}</p>}
                <p className="bin-small bin-photo-hint">Up to three JPG, PNG or WebP photos. Only authorized administrators can view submitted photos.</p>
              </section>
              {error && <p className="bin-error" role="alert">{error}</p>}
              <button className="bin-button bin-full" type="submit" disabled={!issue || submitting || preparing}>{submitting ? 'Submitting…' : 'Submit report'}</button>
              <p className="bin-muted bin-small">No account or contact information required. Remain at a safe distance from the waste bin.</p>
            </form>
          </>}
      </div>
    </main>
  );
}
