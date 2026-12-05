import { useEffect } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { DEFAULT_CENTER, SEVERITY_COLORS } from '../constants.js';

function Recenter({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (center) map.setView(center, zoom ?? map.getZoom());
  }, [center?.[0], center?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function ClickToPlace({ onPick }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

const TILES = {
  url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
  subdomains: 'abcd',
  maxZoom: 20,
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
};

/** Tap-to-drop-a-pin map used when reporting an animal. */
export function MapPicker({ value, onChange, height = 280 }) {
  const center = value ? [value.lat, value.lng] : DEFAULT_CENTER;
  return (
    <MapContainer
      center={center}
      zoom={value ? 16 : 7}
      style={{ height }}
      className="w-full rounded-lg border border-stone-300"
      scrollWheelZoom={false}
    >
      <TileLayer {...TILES} />
      <ClickToPlace onPick={onChange} />
      {value && (
        <>
          <Recenter center={[value.lat, value.lng]} zoom={16} />
          <CircleMarker
            center={[value.lat, value.lng]}
            radius={11}
            pathOptions={{ color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 }}
          />
        </>
      )}
    </MapContainer>
  );
}

/**
 * Read-only overview map. `points`: [{ id, lat, lng, color, label }]
 */
export function OverviewMap({ points, height = 320, center }) {
  const first = points[0];
  const c = center || (first ? [first.lat, first.lng] : DEFAULT_CENTER);
  return (
    <MapContainer
      center={c}
      zoom={first || center ? 11 : 7}
      style={{ height }}
      className="w-full rounded-lg border border-stone-300"
      scrollWheelZoom={false}
    >
      <TileLayer {...TILES} />
      {points.map((p) => (
        <CircleMarker
          key={p.id}
          center={[p.lat, p.lng]}
          radius={p.radius ?? 9}
          pathOptions={{ color: '#fff', weight: 2, fillColor: p.color || SEVERITY_COLORS.moderate, fillOpacity: 0.95 }}
        >
          {p.label && <Popup>{p.label}</Popup>}
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
