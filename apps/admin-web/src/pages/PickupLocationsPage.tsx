
import { useCallback, useEffect, useRef, useState } from 'react';

import mapboxgl, {
  type Map as MapboxMap,
  type Marker as MapboxMarker,
} from 'mapbox-gl';

import 'mapbox-gl/dist/mapbox-gl.css';
import './PickupLocationsPage.css';

import { env } from '../config/env';

import {
  getPickupLocations,
  createPickupLocation,
  updatePickupLocation,
  deletePickupLocation,
  verifyPickupLocation,
  getAreasAdmin,
} from '../services/adminApi';

import type {
  PickupLocation,
  AdminArea,
} from '../services/adminApi';

mapboxgl.accessToken = env.mapboxAccessToken;

const MAP_STYLE = 'mapbox://styles/mapbox/streets-v12';

const DEFAULT_LATITUDE = 6.9271;
const DEFAULT_LONGITUDE = 79.8612;

type LocationSource = 'GEOCODING' | 'MAP_PIN' | 'MANUAL';

type LocationForm = {
  name: string;
  areaId: string;
  address: string;
  latitude: string;
  longitude: string;
  locationSource: LocationSource;
};

type GeocodingResult = {
  id: string;
  name: string;
  fullAddress: string;
  latitude: number;
  longitude: number;
};

const emptyForm: LocationForm = {
  name: '',
  areaId: '',
  address: '',
  latitude: String(DEFAULT_LATITUDE),
  longitude: String(DEFAULT_LONGITUDE),
  locationSource: 'MAP_PIN',
};

export default function PickupLocationsPage() {
  const [locations, setLocations] = useState<PickupLocation[]>([]);
  const [areas, setAreas] = useState<AdminArea[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingLocation, setEditingLocation] =
    useState<PickupLocation | null>(null);

  const [form, setForm] = useState<LocationForm>(emptyForm);

  const [mapReady, setMapReady] = useState(false);

  const [geocodingQuery, setGeocodingQuery] = useState('');
  const [geocodingResults, setGeocodingResults] = useState<
    GeocodingResult[]
  >([]);
  const [geocodingLoading, setGeocodingLoading] = useState(false);

  const mapContainer = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapboxMap | null>(null);
  const markerRef = useRef<MapboxMarker | null>(null);

  // Load locations and areas
  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const [locationData, areaData] = await Promise.all([
        getPickupLocations(),
        getAreasAdmin(),
      ]);

      setLocations(locationData);
      setAreas(areaData);
    } catch (error) {
      console.error('Failed to load pickup locations:', error);
      alert('Failed to load pickup locations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Move marker and map to a selected coordinate
  const updateMarker = useCallback(
    (latitude: number, longitude: number) => {
      const map = mapRef.current;

      if (!map) return;

      if (!markerRef.current) {
        const marker = new mapboxgl.Marker({
          color: '#2563eb',
          draggable: true,
        })
          .setLngLat([longitude, latitude])
          .addTo(map);

        marker.on('dragend', () => {
          const position = marker.getLngLat();

          setForm((previous) => ({
            ...previous,
            latitude: position.lat.toFixed(7),
            longitude: position.lng.toFixed(7),
            locationSource: 'MAP_PIN',
          }));
        });

        markerRef.current = marker;
      } else {
        markerRef.current.setLngLat([longitude, latitude]);
      }

      map.flyTo({
        center: [longitude, latitude],
        zoom: 17,
        essential: true,
      });
    },
    [],
  );

  // Initialize Mapbox only when the form modal is open
  useEffect(() => {
    if (!showForm || !mapContainer.current || mapRef.current) {
      return;
    }

    const latitude = Number(form.latitude) || DEFAULT_LATITUDE;
    const longitude = Number(form.longitude) || DEFAULT_LONGITUDE;

    const map = new mapboxgl.Map({
      container: mapContainer.current,
      style: MAP_STYLE,
      center: [longitude, latitude],
      zoom: 15,
    });

    mapRef.current = map;

    map.addControl(
      new mapboxgl.NavigationControl(),
      'top-right',
    );

    map.on('load', () => {
      setMapReady(true);

      const marker = new mapboxgl.Marker({
        color: '#2563eb',
        draggable: true,
      })
        .setLngLat([longitude, latitude])
        .addTo(map);

      marker.on('dragend', () => {
        const position = marker.getLngLat();

        setForm((previous) => ({
          ...previous,
          latitude: position.lat.toFixed(7),
          longitude: position.lng.toFixed(7),
          locationSource: 'MAP_PIN',
        }));
      });

      markerRef.current = marker;
    });

    map.on('click', (event) => {
      const { lng, lat } = event.lngLat;

      markerRef.current?.setLngLat([lng, lat]);

      setForm((previous) => ({
        ...previous,
        latitude: lat.toFixed(7),
        longitude: lng.toFixed(7),
        locationSource: 'MAP_PIN',
      }));
    });

    return () => {
      markerRef.current?.remove();
      markerRef.current = null;

      map.remove();
      mapRef.current = null;

      setMapReady(false);
    };
    // The map is initialized once when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showForm]);

  // Filter locations
  const filteredLocations = locations.filter((location) => {
    const searchText = search.toLowerCase();

    const matchesSearch =
      location.name.toLowerCase().includes(searchText) ||
      (location.address ?? '').toLowerCase().includes(searchText) ||
      (location.area?.name ?? '').toLowerCase().includes(searchText);

    const matchesArea =
      !areaFilter || location.areaId === areaFilter;

    return matchesSearch && matchesArea;
  });

  // Open create modal
  const openCreateForm = () => {
    setEditingLocation(null);

    setForm({
      ...emptyForm,
      areaId: areas[0]?.id ?? '',
    });

    setGeocodingQuery('');
    setGeocodingResults([]);

    setShowForm(true);
  };

  // Open edit modal
  const openEditForm = (location: PickupLocation) => {
    setEditingLocation(location);

    setForm({
      name: location.name,
      areaId: location.areaId,
      address: location.address ?? '',
      latitude: String(location.latitude ?? DEFAULT_LATITUDE),
      longitude: String(location.longitude ?? DEFAULT_LONGITUDE),
      locationSource: 'MAP_PIN',
    });

    setGeocodingQuery('');
    setGeocodingResults([]);

    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingLocation(null);
    setMapReady(false);
  };

  // Handle text inputs
  const handleInputChange = (
    field: keyof LocationForm,
    value: string,
  ) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  // Handle manual coordinate changes
  const handleCoordinateChange = (
    field: 'latitude' | 'longitude',
    value: string,
  ) => {
    const nextForm = {
      ...form,
      [field]: value,
      locationSource: 'MANUAL' as LocationSource,
    };

    setForm(nextForm);

    const latitude = Number(nextForm.latitude);
    const longitude = Number(nextForm.longitude);

    if (
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180
    ) {
      markerRef.current?.setLngLat([longitude, latitude]);
    }
  };

  // Search address using Mapbox Geocoding API
  const searchAddress = async () => {
    if (!geocodingQuery.trim()) {
      alert('Enter an address to search.');
      return;
    }

    try {
      setGeocodingLoading(true);
      setGeocodingResults([]);

      const params = new URLSearchParams({
        q: geocodingQuery,
        access_token: env.mapboxAccessToken,
        country: 'LK',
        limit: '5',
      });

      const response = await fetch(
        `https://api.mapbox.com/search/geocode/v6/forward?${params.toString()}`,
      );

      if (!response.ok) {
        throw new Error('Mapbox address search failed.');
      }

      const data = await response.json();

      const results: GeocodingResult[] = (
        data.features ?? []
      ).map((feature: any) => ({
        id: feature.id,
        name:
          feature.properties?.name ??
          feature.properties?.name_preferred ??
          'Unknown location',
        fullAddress:
          feature.properties?.full_address ??
          feature.properties?.place_formatted ??
          '',
        longitude: feature.geometry.coordinates[0],
        latitude: feature.geometry.coordinates[1],
      }));

      setGeocodingResults(results);

      if (results.length === 0) {
        alert('No matching addresses found. Try another search.');
      }
    } catch (error) {
      console.error('Geocoding error:', error);
      alert('Could not search this address.');
    } finally {
      setGeocodingLoading(false);
    }
  };

  // Select a Mapbox search result
  const selectGeocodingResult = (result: GeocodingResult) => {
    setForm((previous) => ({
      ...previous,
      address: result.fullAddress || result.name,
      latitude: String(result.latitude),
      longitude: String(result.longitude),
      locationSource: 'GEOCODING',
    }));

    setGeocodingResults([]);

    updateMarker(result.latitude, result.longitude);
  };

  // Save location
  const handleSave = async () => {
    if (!form.name.trim()) {
      alert('Pickup location name is required.');
      return;
    }

    if (!form.areaId) {
      alert('Please select an area.');
      return;
    }

    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      alert('Please enter valid latitude and longitude values.');
      return;
    }

    try {
      setSaving(true);

      const payload = {
        name: form.name.trim(),
        areaId: form.areaId,
        address: form.address.trim() || undefined,
        latitude,
        longitude,
        locationSource: form.locationSource,
      };

      if (editingLocation) {
        await updatePickupLocation(editingLocation.id, payload);
      } else {
        await createPickupLocation(payload);
      }

      closeForm();
      await loadData();

      alert(
        editingLocation
          ? 'Pickup location updated successfully.'
          : 'Pickup location created successfully.',
      );
    } catch (error) {
      console.error('Save location error:', error);
      alert('Failed to save pickup location.');
    } finally {
      setSaving(false);
    }
  };

  // Verify coordinates
  const handleVerify = async (location: PickupLocation) => {
    if (
      !window.confirm(
        `Verify the coordinates for "${location.name}"?`,
      )
    ) {
      return;
    }

    try {
      await verifyPickupLocation(location.id);
      await loadData();
    } catch (error) {
      console.error('Verification error:', error);
      alert('Failed to verify pickup location.');
    }
  };

  // Delete location
  const handleDelete = async (location: PickupLocation) => {
    if (
      !window.confirm(
        `Are you sure you want to delete "${location.name}"?`,
      )
    ) {
      return;
    }

    try {
      await deletePickupLocation(location.id);
      await loadData();
    } catch (error) {
      console.error('Delete location error:', error);

      alert(
        'Could not delete this location. It may already be assigned to a route or citizen.',
      );
    }
  };

  const verifiedCount = locations.filter(
    (location) => location.locationStatus === 'VERIFIED',
  ).length;

  const pendingCount = locations.length - verifiedCount;

  return (
    <div className="pickup-page">
      <div className="pickup-header">
        <div>
          <h1>Pickup Locations</h1>
          <p>
            Manage garbage collection points and their exact
            geographical coordinates.
          </p>
        </div>

        <button
          className="pickup-primary-button"
          onClick={openCreateForm}
        >
          + Add Pickup Location
        </button>
      </div>

      <div className="pickup-stats">
        <div className="pickup-stat-card">
          <span>Total Locations</span>
          <strong>{locations.length}</strong>
        </div>

        <div className="pickup-stat-card">
          <span>Verified</span>
          <strong>{verifiedCount}</strong>
        </div>

        <div className="pickup-stat-card">
          <span>Pending Verification</span>
          <strong>{pendingCount}</strong>
        </div>
      </div>

      <div className="pickup-toolbar">
        <input
          type="text"
          placeholder="Search locations..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <select
          value={areaFilter}
          onChange={(event) => setAreaFilter(event.target.value)}
        >
          <option value="">All Areas</option>

          {areas.map((area) => (
            <option key={area.id} value={area.id}>
              {area.name}
            </option>
          ))}
        </select>
      </div>

      <div className="pickup-table-wrapper">
        {loading ? (
          <div className="pickup-empty">
            Loading locations...
          </div>
        ) : filteredLocations.length === 0 ? (
          <div className="pickup-empty">
            No pickup locations found.
          </div>
        ) : (
          <table className="pickup-table">
            <thead>
              <tr>
                <th>Location</th>
                <th>Area</th>
                <th>Coordinates</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredLocations.map((location) => (
                <tr key={location.id}>
                  <td>
                    <strong>{location.name}</strong>
                    <small>
                      {location.address || 'No address'}
                    </small>
                  </td>

                  <td>{location.area?.name ?? '—'}</td>

                  <td className="pickup-coordinates">
                    {location.latitude != null &&
                    location.longitude != null
                      ? `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`
                      : 'Not set'}
                  </td>

                  <td>
                    <span
                      className={`pickup-status ${
                        location.locationStatus === 'VERIFIED'
                          ? 'verified'
                          : 'pending'
                      }`}
                    >
                      {location.locationStatus ?? 'PENDING'}
                    </span>
                  </td>

                  <td>
                    <div className="pickup-actions">
                      <button
                        className="pickup-action-button"
                        onClick={() => openEditForm(location)}
                      >
                        Edit
                      </button>

                      {location.locationStatus !== 'VERIFIED' && (
                        <button
                          className="pickup-action-button verify"
                          onClick={() => void handleVerify(location)}
                        >
                          Verify
                        </button>
                      )}

                      <button
                        className="pickup-action-button delete"
                        onClick={() => void handleDelete(location)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showForm && (
        <div
          className="pickup-modal-overlay"
          onClick={closeForm}
        >
          <div
            className="pickup-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="pickup-modal-header">
              <div>
                <h2>
                  {editingLocation
                    ? 'Edit Pickup Location'
                    : 'Add Pickup Location'}
                </h2>

                <p>
                  Search for an address or select the exact point
                  on the map.
                </p>
              </div>

              <button
                className="pickup-close-button"
                onClick={closeForm}
              >
                ×
              </button>
            </div>

            <div className="pickup-modal-body">
              <div className="pickup-form-grid">
                <div className="pickup-field">
                  <label>Location Name *</label>

                  <input
                    value={form.name}
                    onChange={(event) =>
                      handleInputChange('name', event.target.value)
                    }
                    placeholder="e.g. Negombo Main Street"
                  />
                </div>

                <div className="pickup-field">
                  <label>Area *</label>

                  <select
                    value={form.areaId}
                    onChange={(event) =>
                      handleInputChange('areaId', event.target.value)
                    }
                  >
                    <option value="">Select an area</option>

                    {areas.map((area) => (
                      <option key={area.id} value={area.id}>
                        {area.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="pickup-field full">
                  <label>Address</label>

                  <input
                    value={form.address}
                    onChange={(event) =>
                      handleInputChange('address', event.target.value)
                    }
                    placeholder="Enter the full pickup location address"
                  />
                </div>
              </div>

              <div className="pickup-geocoding">
                <label>Search Address</label>

                <div className="pickup-geocoding-input">
                  <input
                    value={geocodingQuery}
                    onChange={(event) =>
                      setGeocodingQuery(event.target.value)
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void searchAddress();
                      }
                    }}
                    placeholder="Search a street, building or landmark..."
                  />

                  <button
                    onClick={() => void searchAddress()}
                    disabled={geocodingLoading}
                  >
                    {geocodingLoading
                      ? 'Searching...'
                      : 'Search'}
                  </button>
                </div>

                {geocodingResults.length > 0 && (
                  <div className="pickup-geocoding-results">
                    {geocodingResults.map((result) => (
                      <button
                        key={result.id}
                        onClick={() =>
                          selectGeocodingResult(result)
                        }
                      >
                        <strong>{result.name}</strong>
                        <small>{result.fullAddress}</small>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pickup-map-instructions">
                <strong>Set the exact pickup point</strong>
                <span>
                  Click anywhere on the map or drag the blue marker
                  to the correct location.
                </span>
              </div>

              <div
                ref={mapContainer}
                className="pickup-map"
              />

              <div className="pickup-coordinate-grid">
                <div className="pickup-field">
                  <label>Latitude</label>

                  <input
                    type="number"
                    step="any"
                    value={form.latitude}
                    onChange={(event) =>
                      handleCoordinateChange(
                        'latitude',
                        event.target.value,
                      )
                    }
                  />
                </div>

                <div className="pickup-field">
                  <label>Longitude</label>

                  <input
                    type="number"
                    step="any"
                    value={form.longitude}
                    onChange={(event) =>
                      handleCoordinateChange(
                        'longitude',
                        event.target.value,
                      )
                    }
                  />
                </div>
              </div>

              <p className="pickup-map-note">
                {mapReady
                  ? 'Map ready. Drag the marker or click the map to adjust coordinates.'
                  : 'Loading Mapbox map...'}
              </p>
            </div>

            <div className="pickup-modal-footer">
              <button
                className="pickup-secondary-button"
                onClick={closeForm}
                disabled={saving}
              >
                Cancel
              </button>

              <button
                className="pickup-primary-button"
                onClick={() => void handleSave()}
                disabled={saving}
              >
                {saving
                  ? 'Saving...'
                  : editingLocation
                    ? 'Update Location'
                    : 'Save Location'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
