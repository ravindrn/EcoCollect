import { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { getSmartBins, type AdminSmartBin } from '../services/adminApi';
import { ApiError } from '../services/http';
import { colors } from '../theme/colors';

setWorkerUrl(maplibreWorkerUrl);

const REFRESH_MS = 10000;
const MAP_CENTER: [number, number] = [80.2215, 6.0375];
const MAP_ZOOM = 13;

type State =
  | { kind: 'loading' }
  | { kind: 'ok'; bins: AdminSmartBin[] }
  | { kind: 'error'; message: string };

function statusColor(status: SmartBinStatus, isOffline: boolean): string {
  if (isOffline) return '#94A3B8'; // gray — no recent data
  if (status === 'FULL') return colors.error;
  if (status === 'HALF') return colors.warning;
  return colors.success;
}

type SmartBinStatus = 'OK' | 'HALF' | 'FULL';

function makeBinIcon(color: string, fillPct: number): HTMLDivElement {
  const el = document.createElement('div');
  el.style.cssText = `
    position: relative;
    width: 36px;
    height: 44px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  `;
  el.innerHTML = `
    <svg width="36" height="44" viewBox="0 0 36 44" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <clipPath id="binClip-${Math.random().toString(36).slice(2)}">
          <rect x="6" y="10" width="24" height="28" rx="3" />
        </clipPath>
      </defs>
      <!-- bin body -->
      <rect x="6" y="10" width="24" height="28" rx="3" fill="white" stroke="${color}" stroke-width="2" />
      <!-- fill level (from bottom up) -->
      <rect x="8" y="${10 + 26 * (1 - fillPct / 100)}" width="20" height="${26 * (fillPct / 100)}" fill="${color}" opacity="0.7" />
      <!-- lid -->
      <rect x="4" y="6" width="28" height="5" rx="2" fill="${color}" />
      <!-- handle -->
      <rect x="14" y="2" width="8" height="4" rx="1" fill="${color}" />
    </svg>
    <div style="
      position: absolute;
      bottom: -2px;
      left: 50%;
      transform: translateX(-50%);
      background: ${color};
      color: white;
      font-size: 9px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 999px;
      white-space: nowrap;
      box-shadow: 0 1px 3px rgba(15,23,42,0.3);
    ">${fillPct}%</div>
  `;
  return el;
}

export function SmartBinsPage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);

  // ---------- Map setup ----------
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: MAP_CENTER,
      zoom: MAP_ZOOM,
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    mapRef.current = map;

    setTimeout(() => map.resize(), 200);
    const handleResize = () => map.resize();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      map.remove();
      mapRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  // ---------- Fetch bins periodically ----------
  const load = useCallback(async () => {
    try {
      const bins = await getSmartBins();
      setState({ kind: 'ok', bins });
      setLastRefresh(new Date().toLocaleTimeString());
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Failed to load smart bins';
      setState({ kind: 'error', message });
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [load]);

  // ---------- Update markers ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || state.kind !== 'ok') return;

    const seen = new Set<string>();

    state.bins.forEach((bin) => {
      if (bin.latitude == null || bin.longitude == null) return;
      seen.add(bin.id);

      const color = statusColor(bin.status, bin.isOffline);
      const icon = makeBinIcon(color, bin.fillLevel);

      icon.addEventListener('click', () => {
        setSelectedId((current) => (current === bin.id ? null : bin.id));
      });

      const existing = markersRef.current.get(bin.id);
      if (existing) {
        existing.setLngLat([bin.longitude, bin.latitude]);
        existing.remove();
      }

      const marker = new maplibregl.Marker({ element: icon })
        .setLngLat([bin.longitude, bin.latitude])
        .addTo(map);
      markersRef.current.set(bin.id, marker);
    });

    // Remove bins that no longer exist
    markersRef.current.forEach((marker, id) => {
      if (!seen.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    });
  }, [state]);

  const selectedBin =
    state.kind === 'ok' && selectedId
      ? state.bins.find((b) => b.id === selectedId) ?? null
      : null;

  const totalBins = state.kind === 'ok' ? state.bins.length : 0;
  const fullCount =
    state.kind === 'ok'
      ? state.bins.filter((b) => b.status === 'FULL' && !b.isOffline).length
      : 0;
  const offlineCount =
    state.kind === 'ok' ? state.bins.filter((b) => b.isOffline).length : 0;

  return (
    <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>
      {/* Sidebar */}
      <div
        style={{
          width: 320,
          background: colors.surface,
          borderRight: `1px solid ${colors.border}`,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: 20, borderBottom: `1px solid ${colors.border}` }}>
          <h2
            style={{
              margin: 0,
              fontSize: 18,
              fontWeight: 800,
              color: colors.textPrimary,
            }}
          >
            Smart Bins
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: colors.textMuted }}>
            {lastRefresh ? `Updated ${lastRefresh}` : '—'} · auto 10s
          </p>

          <div
            style={{
              display: 'flex',
              gap: 8,
              marginTop: 12,
              flexWrap: 'wrap',
            }}
          >
            <Stat label="Total" value={totalBins} color={colors.primary} />
            <Stat label="Full" value={fullCount} color={colors.error} />
            <Stat label="Offline" value={offlineCount} color={colors.textMuted} />
          </div>
        </div>

        <div style={{ padding: 12, overflowY: 'auto', flex: 1 }}>
          {state.kind === 'loading' && (
            <p style={{ color: colors.textSecondary, fontSize: 13 }}>
              Loading…
            </p>
          )}

          {state.kind === 'error' && (
            <div
              style={{
                background: colors.errorSoft,
                border: '1px solid #FECACA',
                color: colors.error,
                borderRadius: 8,
                padding: 10,
                fontSize: 12,
              }}
            >
              {state.message}
            </div>
          )}

          {state.kind === 'ok' && state.bins.length === 0 && (
            <p
              style={{
                padding: 20,
                textAlign: 'center',
                color: colors.textMuted,
                fontSize: 13,
              }}
            >
              No bins configured. Seed the database or send MQTT telemetry.
            </p>
          )}

          {state.kind === 'ok' &&
            state.bins.map((bin) => {
              const isSelected = bin.id === selectedId;
              const color = statusColor(bin.status, bin.isOffline);
              return (
                <button
                  key={bin.id}
                  onClick={() =>
                    setSelectedId((current) =>
                      current === bin.id ? null : bin.id,
                    )
                  }
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    background: isSelected
                      ? colors.primarySoft
                      : 'transparent',
                    border: `1px solid ${
                      isSelected ? colors.primaryLight : 'transparent'
                    }`,
                    borderRadius: 10,
                    padding: '10px 12px',
                    marginBottom: 6,
                    cursor: 'pointer',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 8,
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 700,
                          color: isSelected
                            ? colors.primary
                            : colors.textPrimary,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {bin.name ?? bin.binId}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: colors.textMuted,
                          marginTop: 2,
                        }}
                      >
                        {bin.binId}
                        {bin.areaName ? ` · ${bin.areaName}` : ''}
                      </div>
                    </div>
                    <span
                      style={{
                        background: color,
                        color: 'white',
                        borderRadius: 999,
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '2px 8px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {bin.isOffline ? 'OFFLINE' : bin.status}
                    </span>
                  </div>

                  <div style={{ marginTop: 8 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 11,
                        color: colors.textSecondary,
                        marginBottom: 3,
                      }}
                    >
                      <span>Fill</span>
                      <span style={{ fontWeight: 700 }}>{bin.fillLevel}%</span>
                    </div>
                    <div
                      style={{
                        height: 5,
                        background: colors.border,
                        borderRadius: 3,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${bin.fillLevel}%`,
                          height: '100%',
                          background: color,
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      marginTop: 6,
                      fontSize: 11,
                      color: colors.textMuted,
                    }}
                  >
                    {bin.weightKg.toFixed(1)} kg
                    {bin.maxWeightKg
                      ? ` / ${bin.maxWeightKg.toFixed(0)} kg`
                      : ''}
                  </div>
                </button>
              );
            })}
        </div>
      </div>

      {/* Map */}
      <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

        {/* Legend */}
        <div
          style={{
            position: 'absolute',
            bottom: 16,
            left: 16,
            background: 'rgba(255,255,255,0.95)',
            border: `1px solid ${colors.border}`,
            borderRadius: 10,
            padding: '8px 12px',
            fontSize: 12,
            color: colors.textPrimary,
            zIndex: 1000,
            display: 'flex',
            gap: 14,
            alignItems: 'center',
            boxShadow: '0 2px 8px rgba(15,23,42,0.1)',
          }}
        >
          <LegendItem color={colors.success} label="OK" />
          <LegendItem color={colors.warning} label="Half" />
          <LegendItem color={colors.error} label="Full" />
          <LegendItem color={colors.textMuted} label="Offline" />
        </div>

        {/* Selected bin detail card */}
        {selectedBin && (
          <div
            style={{
              position: 'absolute',
              top: 16,
              right: 16,
              background: 'rgba(255,255,255,0.97)',
              border: `1px solid ${colors.border}`,
              borderRadius: 12,
              padding: 16,
              fontSize: 13,
              color: colors.textPrimary,
              minWidth: 240,
              zIndex: 1000,
              boxShadow: '0 4px 16px rgba(15,23,42,0.1)',
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: 4 }}>
              {selectedBin.name ?? selectedBin.binId}
            </div>
            <div
              style={{
                fontSize: 12,
                color: colors.textSecondary,
                marginBottom: 10,
              }}
            >
              {selectedBin.binId}
              {selectedBin.areaName ? ` · ${selectedBin.areaName}` : ''}
            </div>

            <DetailRow label="Status">
              <span
                style={{
                  background: statusColor(
                    selectedBin.status,
                    selectedBin.isOffline,
                  ),
                  color: 'white',
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {selectedBin.isOffline ? 'OFFLINE' : selectedBin.status}
              </span>
            </DetailRow>
            <DetailRow label="Fill level">
              <strong>{selectedBin.fillLevel}%</strong>
            </DetailRow>
            <DetailRow label="Weight">
              <strong>
                {selectedBin.weightKg.toFixed(1)} kg
                {selectedBin.maxWeightKg
                  ? ` / ${selectedBin.maxWeightKg.toFixed(0)} kg`
                  : ''}
              </strong>
            </DetailRow>
            <DetailRow label="Last seen">
              {new Date(selectedBin.lastSeenAt).toLocaleTimeString()}
            </DetailRow>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div
      style={{
        background: colors.background,
        padding: '6px 10px',
        borderRadius: 8,
        minWidth: 64,
      }}
    >
      <div
        style={{
          fontSize: 10,
          fontWeight: 600,
          color: colors.textMuted,
          textTransform: 'uppercase',
          letterSpacing: 0.4,
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 16, fontWeight: 800, color }}>{value}</div>
    </div>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <span
        style={{
          width: 10,
          height: 10,
          borderRadius: 5,
          background: color,
        }}
      />
      {label}
    </span>
  );
}

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '4px 0',
        fontSize: 12,
      }}
    >
      <span style={{ color: colors.textMuted }}>{label}</span>
      <span style={{ color: colors.textPrimary, fontWeight: 600 }}>
        {children}
      </span>
    </div>
  );
}