import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { ProcView, TraceEvent } from '../engine/types'
import { SectionHead } from './SectionHead'

interface Props {
  events: TraceEvent[]
  tick: number
  procs: ProcView[]
  seed: number
  playing: boolean
}

const MAX_ROWS = 200

function upperBound(list: TraceEvent[], tick: number): number {
  let lo = 0
  let hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (list[mid].t <= tick) lo = mid + 1
    else hi = mid
  }
  return lo
}

function groupByProcess(events: TraceEvent[]): Map<string, TraceEvent[]> {
  const groups = new Map<string, TraceEvent[]>()
  for (const event of events) {
    if (event.pid === null) continue
    const list = groups.get(event.name)
    if (list) list.push(event)
    else groups.set(event.name, [event])
  }
  return groups
}

const TraceRows = memo(function TraceRows({ rows }: { rows: TraceEvent[] }) {
  return (
    <>
      {rows.map((event, i) => (
        <div className="trace-row" data-kind={event.kind} key={`${event.t}-${event.name}-${i}`}>
          <span className="trace-t">{String(event.t).padStart(4, '0')}</span>
          <span className="trace-p">{event.name}</span>
          <span className="trace-msg">{event.text}</span>
        </div>
      ))}
    </>
  )
})

export function TracePanel({ events, tick, procs, seed, playing }: Props) {
  const [filter, setFilter] = useState('all')
  const listRef = useRef<HTMLDivElement>(null)
  const names = procs.map((p) => p.name)
  const active = filter !== 'all' && names.includes(filter) ? filter : 'all'

  const grouped = useMemo(() => groupByProcess(events), [events])
  const list = active === 'all' ? events : (grouped.get(active) ?? [])

  const count = useMemo(() => upperBound(list, tick), [list, tick])

  const rows = useMemo(() => {
    const next: TraceEvent[] = []
    for (let i = count - 1; i >= 0 && next.length < MAX_ROWS; i--) next.push(list[i])
    return next.reverse()
  }, [list, count])

  useEffect(() => {
    if (!playing) return
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count, active, playing])

  return (
    <aside className="trace">
      <div className="trace-head">
        <SectionHead
          title="Event trace"
          caption="Every state change, newest last. Filter by a process to follow its story."
        />
        <div className="trace-tools">
          <select
            className="trace-select"
            value={active}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter trace by process"
          >
            <option value="all">all processes</option>
            {names.map((name) => (
              <option value={name} key={name}>
                {name}
              </option>
            ))}
          </select>
          <span className="trace-count">
            {count} {count === 1 ? 'event' : 'events'}
          </span>
        </div>
      </div>

      <div className="trace-list" ref={listRef}>
        {rows.length === 0 && <div className="queue-empty">no events yet — press run</div>}
        <TraceRows rows={rows} />
      </div>

      <div className="trace-foot">
        <span>deterministic replay</span>
        <span>seed {seed}</span>
      </div>
    </aside>
  )
}
