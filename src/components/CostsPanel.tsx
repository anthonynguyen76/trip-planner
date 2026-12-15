import { useState } from 'react'
import { formatDay } from '../lib/dates'
import { linkLabel } from '../lib/links'
import { byDate, byType, costDate, estimateOf, money, moneyRange, sumCosts, toHome, type Totals } from '../lib/money'
import type { TripStore } from '../lib/store'
import { COST_TYPES, type Cost, type CostType, type Trip, type TripData } from '../lib/types'
import { LinkSelect } from './LinkSelect'

interface Props {
  store: TripStore
  data: TripData
}

const num = (v: string): number | null => {
  const n = Number(v.replace(/,/g, '').trim())
  return v.trim() === '' || !Number.isFinite(n) ? null : n
}

function TotalLine({ t, trip }: { t: Totals; trip: Trip }) {
  const cur = trip.home_currency
  return (
    <span className="muted small">
      expected {moneyRange(t.expected, cur)}
      {t.actual ? ` · paid ${moneyRange({ low: t.actual, high: t.actual }, cur)}` : ''}
    </span>
  )
}

/** The amounts of one cost, in its own currency and (when different) in the home currency. */
function amountText(c: Cost, trip: Trip): string {
  const home = trip.home_currency
  const both = (n: number) => {
    const h = toHome(n, c.currency, trip)
    return c.currency === home ? money(n, home) : `${money(n, c.currency)}${h != null ? ` (${moneyRange({ low: h, high: h }, home)})` : ' (no rate)'}`
  }
  const est = estimateOf(c)
  const parts: string[] = []
  if (c.actual != null) parts.push(`paid ${both(c.actual)}`)
  if (est) parts.push(`estimate ${est.low === est.high ? both(est.low) : `${both(est.low)} – ${both(est.high)}`}`)
  return parts.join(' · ') || 'no amount'
}

function CostItem({ c, data, store }: { c: Cost; data: TripData; store: TripStore }) {
  const upd = (patch: Partial<Cost>) => store.update('costs', c.id, patch)
  const currencies = [data.trip.home_currency, ...Object.keys(data.trip.rates ?? {})]
  if (!currencies.includes(c.currency)) currencies.push(c.currency)
  const link = linkLabel(c, data)
  const date = costDate(c, data)
  return (
    <li>
      <details className="cost">
        <summary>
          <span className="grow">
            <strong>{c.name}</strong>
            <br />
            <span className="small">{amountText(c, data.trip)}</span>
            {(link || date) && (
              <span className="muted small">
                <br />
                {[date ? formatDay(date) : '', link].filter(Boolean).join(' · ')}
              </span>
            )}
          </span>
        </summary>
        <div className="cost-edit">
          <label>
            Name
            <input defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && upd({ name: e.target.value.trim() })} />
          </label>
          <div className="grid3">
            <label>
              Type
              <select value={c.type} onChange={(e) => upd({ type: e.target.value as CostType })}>
                {COST_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Currency
              <select value={c.currency} onChange={(e) => upd({ currency: e.target.value })}>
                {currencies.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Date
              <input type="date" value={c.date ?? ''} onChange={(e) => upd({ date: e.target.value || null })} />
            </label>
            <label>
              Estimate low
              <input inputMode="decimal" defaultValue={c.est_low ?? ''} onBlur={(e) => num(e.target.value) !== c.est_low && upd({ est_low: num(e.target.value) })} />
            </label>
            <label>
              Estimate high
              <input inputMode="decimal" defaultValue={c.est_high ?? ''} onBlur={(e) => num(e.target.value) !== c.est_high && upd({ est_high: num(e.target.value) })} />
            </label>
            <label>
              Actual
              <input inputMode="decimal" defaultValue={c.actual ?? ''} onBlur={(e) => num(e.target.value) !== c.actual && upd({ actual: num(e.target.value) })} />
            </label>
          </div>
          <label>
            Links to
            <LinkSelect data={data} value={c} onChange={(t) => upd(t)} />
          </label>
          <label>
            Notes
            <textarea rows={2} defaultValue={c.notes} onBlur={(e) => e.target.value !== c.notes && upd({ notes: e.target.value })} />
          </label>
          <p className="muted small">
            With no date, a cost takes the date of its flight, the check-in date of its hotel, or the day of its place. Otherwise it counts only in the trip
            total.
          </p>
          <button className="link-btn small" onClick={() => window.confirm(`Delete the cost "${c.name}"?`) && store.remove('costs', c.id)}>
            Delete cost
          </button>
        </div>
      </details>
    </li>
  )
}

export function CostsPanel({ store, data }: Props) {
  const { trip } = data
  const [view, setView] = useState<'type' | 'day'>('type')
  const [name, setName] = useState('')
  const [type, setType] = useState<CostType>('activities')
  const all = sumCosts(data.costs, trip)
  const cur = trip.home_currency

  const add = async () => {
    if (!name.trim()) return
    await store.insert('costs', { name: name.trim(), type, currency: cur, notes: '' })
    setName('')
  }

  const types = byType(data.costs)
  const dates = byDate(data)
  const undated = data.costs.filter((c) => !costDate(c, data))
  const list = (costs: Cost[]) => (
    <ul className="costs">
      {costs.map((c) => (
        <CostItem key={c.id} c={c} data={data} store={store} />
      ))}
    </ul>
  )

  return (
    <div className="panel-pad">
      <div className="card totals">
        <div className="row between">
          <strong>Expected trip total</strong>
          <strong>{moneyRange(all.expected, cur)}</strong>
        </div>
        <div className="row between small">
          <span>Paid so far (actual)</span>
          <span>{moneyRange({ low: all.actual, high: all.actual }, cur)}</span>
        </div>
        <div className="row between small">
          <span>All estimates</span>
          <span>{moneyRange(all.estimate, cur)}</span>
        </div>
        <p className="muted small">The expected total uses the actual amount where you have one, and the estimate where you do not.</p>
        {all.noRate > 0 && <p className="warn small">{all.noRate} cost(s) use a currency with no exchange rate. Add the rate in the Trip tab.</p>}
      </div>

      <div className="row wrap">
        <input placeholder="New cost, for example Disney tickets" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <select value={type} onChange={(e) => setType(e.target.value as CostType)} aria-label="Type of the new cost">
          {COST_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <button className="primary" onClick={add}>
          Add
        </button>
      </div>

      <div className="seg filters" role="group" aria-label="Group costs">
        <button className={view === 'type' ? 'on' : ''} onClick={() => setView('type')}>
          By type
        </button>
        <button className={view === 'day' ? 'on' : ''} onClick={() => setView('day')}>
          By day
        </button>
      </div>

      {view === 'type' &&
        COST_TYPES.filter((t) => types.has(t.value)).map((t) => {
          const costs = types.get(t.value)!
          return (
            <section key={t.value}>
              <h3 className="row between">
                {t.label} <TotalLine t={sumCosts(costs, trip)} trip={trip} />
              </h3>
              {list(costs)}
            </section>
          )
        })}

      {view === 'day' && (
        <>
          {[...dates.keys()].sort().map((d) => {
            const costs = dates.get(d)!
            return (
              <section key={d}>
                <h3 className="row between">
                  {formatDay(d)} <TotalLine t={sumCosts(costs, trip)} trip={trip} />
                </h3>
                {list(costs)}
              </section>
            )
          })}
          {undated.length > 0 && (
            <section>
              <h3 className="row between">
                No date <TotalLine t={sumCosts(undated, trip)} trip={trip} />
              </h3>
              {list(undated)}
            </section>
          )}
        </>
      )}

      {data.costs.length === 0 && <p className="muted">No costs yet. Add one above, or import your bookings in the Trip tab.</p>}
    </div>
  )
}
