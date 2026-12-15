import { AdvancedMarker, Map, Polyline, useMap, type MapMouseEvent } from '@vis.gl/react-google-maps'
import { useEffect, type CSSProperties } from 'react'
import { env } from '../lib/env'

export interface MapMarker {
  id: string
  lat: number
  lng: number
  kind: 'stop' | 'hotel' | 'idea' | 'place' | 'airport'
  label?: string
  color: string
  title: string
  selected?: boolean
}

export interface MapPath {
  id: string
  path: { lat: number; lng: number }[]
  color: string
  /** A straight line where Google has no route yet. */
  dashed?: boolean
  /** A flight: drawn along the curve of the earth. */
  flight?: boolean
}

export type MapClick = { placeId: string; lat: number; lng: number } | { placeId?: undefined; lat: number; lng: number }

interface Props {
  markers: MapMarker[]
  paths: MapPath[]
  /** When this value changes, the map zooms to show all markers. */
  fitKey: string
  onMarkerClick: (id: string) => void
  onMapClick: (c: MapClick) => void
}

function FitBounds({ markers, fitKey }: { markers: MapMarker[]; fitKey: string }) {
  const map = useMap()
  useEffect(() => {
    if (!map || markers.length === 0) return
    if (markers.length === 1) {
      map.setCenter(markers[0])
      map.setZoom(15)
      return
    }
    const b = new google.maps.LatLngBounds()
    markers.forEach((m) => b.extend(m))
    map.fitBounds(b, 48)
    // Fit only when fitKey changes, not on each edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitKey])
  return null
}

const dash = (color: string): google.maps.IconSequence[] => [
  { icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: color, scale: 3 }, offset: '0', repeat: '12px' },
]

/** A plane symbol in the middle of a flight arc. */
const plane = (color: string): google.maps.IconSequence[] => [
  {
    // An arrow as an SVG path. (google.maps.SymbolPath is not loaded yet at the first render.)
    icon: { path: 'M 0,-2 L 1.6,1.6 L 0,0.6 L -1.6,1.6 Z', scale: 4, strokeColor: color, fillColor: color, fillOpacity: 1 },
    offset: '50%',
  },
]

export function TripMap({ markers, paths, fitKey, onMarkerClick, onMapClick }: Props) {
  const handleClick = (e: MapMouseEvent) => {
    const ll = e.detail.latLng
    if (!ll) return
    if (e.detail.placeId) {
      // Stop the default Google info window. The app shows its own.
      e.stop()
      onMapClick({ placeId: e.detail.placeId, lat: ll.lat, lng: ll.lng })
    } else {
      onMapClick({ lat: ll.lat, lng: ll.lng })
    }
  }

  return (
    <Map
      mapId={env.mapId}
      defaultCenter={{ lat: 35.68, lng: 139.76 }}
      defaultZoom={11}
      gestureHandling="greedy"
      clickableIcons
      disableDefaultUI={false}
      mapTypeControl={false}
      streetViewControl={false}
      onClick={handleClick}
      className="map"
    >
      <FitBounds markers={markers} fitKey={fitKey} />
      {paths.map((p) => (
        <Polyline
          key={p.id}
          path={p.path}
          strokeColor={p.color}
          geodesic={p.flight}
          strokeOpacity={p.dashed ? 0 : p.flight ? 0.9 : 0.85}
          strokeWeight={p.dashed ? 2 : p.flight ? 3 : 5}
          icons={p.dashed ? dash(p.color) : p.flight ? plane(p.color) : undefined}
        />
      ))}
      {markers.map((m) => (
        <AdvancedMarker
          key={m.id}
          position={m}
          title={m.title}
          zIndex={m.selected ? 1000 : m.kind === 'idea' ? 1 : m.kind === 'hotel' || m.kind === 'airport' ? 50 : 100}
          onClick={() => onMarkerClick(m.id)}
        >
          <div className={`pin pin-${m.kind}${m.selected ? ' selected' : ''}`} style={{ '--c': m.color } as CSSProperties}>
            {m.label}
          </div>
        </AdvancedMarker>
      ))}
    </Map>
  )
}
