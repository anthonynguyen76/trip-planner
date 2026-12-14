import { useEffect, useRef, useState } from 'react'
import { autocomplete, newSessionToken, placeFromGoogle, type PlaceDraft, type Suggestion } from '../lib/google'
import { looksLikeLink, placeFromLink } from '../lib/resolvePlace'

export type Picked = { draft: PlaceDraft; point?: undefined } | { draft?: undefined; point: { lat: number; lng: number; name?: string } }

interface Props {
  placeholder?: string
  bias?: google.maps.LatLngBoundsLiteral
  onPicked: (p: Picked) => Promise<void> | void
}

/** Search by name, or paste a Google Maps link. */
export function AddPlaceBox({ placeholder = 'Search a place or paste a Google Maps link', bias, onPicked }: Props) {
  const [text, setText] = useState('')
  const [items, setItems] = useState<Suggestion[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [active, setActive] = useState(-1)
  const token = useRef<google.maps.places.AutocompleteSessionToken | undefined>(undefined)
  const isLink = looksLikeLink(text)

  useEffect(() => {
    setError(null)
    if (isLink || text.trim().length < 2) {
      setItems([])
      return
    }
    if (!token.current) token.current = newSessionToken()
    let stale = false
    const t = setTimeout(async () => {
      try {
        const s = await autocomplete(text.trim(), bias, token.current)
        if (!stale) {
          setItems(s)
          setActive(-1)
        }
      } catch (e) {
        if (!stale) setError((e as Error).message)
      }
    }, 250)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [text, isLink, bias])

  const finish = async (p: Picked) => {
    await onPicked(p)
    setText('')
    setItems([])
    token.current = undefined
  }

  const choose = async (s: Suggestion) => {
    setBusy(true)
    try {
      await finish({ draft: await placeFromGoogle(s.placeId) })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const addFromLink = async () => {
    setBusy(true)
    try {
      const r = await placeFromLink(text)
      await finish(r.draft ? { draft: r.draft } : { point: r.point! })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, items.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (isLink) addFromLink()
      else if (items[active >= 0 ? active : 0]) choose(items[active >= 0 ? active : 0])
    } else if (e.key === 'Escape') {
      setItems([])
    }
  }

  return (
    <div className="addbox">
      <div className="addbox-row">
        <input
          type="search"
          value={text}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          disabled={busy}
          aria-label={placeholder}
          aria-autocomplete="list"
          aria-expanded={items.length > 0}
        />
        {isLink && (
          <button className="primary" onClick={addFromLink} disabled={busy}>
            {busy ? 'Reading…' : 'Add link'}
          </button>
        )}
      </div>
      {busy && !isLink && <p className="muted small">Getting place details…</p>}
      {error && <p className="err small">{error}</p>}
      {items.length > 0 && (
        <ul className="suggest" role="listbox">
          {items.map((s, i) => (
            <li key={s.placeId} role="option" aria-selected={i === active}>
              <button className={i === active ? 'active' : ''} onClick={() => choose(s)} disabled={busy}>
                <strong>{s.main}</strong>
                <span className="muted small">{s.secondary}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
