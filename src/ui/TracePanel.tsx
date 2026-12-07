import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type { ProcView, TraceEvent } from '../engine/types'
import { SectionHead } from './SectionHead'

interface Props { events: TraceEvent[]; tick: number; procs: ProcView[]; seed: number; playing: boolean }
const MAX_ROWS = 200

function upperBound(list: TraceEvent[], tick: number): number {
  let low = 0
  let high = list.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (list[middle].t <= tick) low = middle + 1
    else high = middle
  }
  return low
}

function groupByProcess(events: TraceEvent[]): Map<string, TraceEvent[]> {
  const groups = new Map<string, TraceEvent[]>()
  for (const event of events) {
    if (event.pid === null) continue
    const current = groups.get(event.name)
    if (current) current.push(event)
    else groups.set(event.name, [event])
  }
  return groups
}

const TraceRows = memo(function TraceRows({ rows }: { rows: TraceEvent[] }) {
  return <>{rows.map((event, index) => <div className="trace-row" data-kind={event.kind} key={`${event.t}-${event.name}-${index}`}>
    <span className="trace-t">{String(event.t).padStart(4, '0')}</span><span className="trace-p">{event.name}</span><span className="trace-msg">{event.text}</span>
  </div>)}</>
})

export function TracePanel({ events, tick, procs, seed, playing }: Props) {
  const [filter, setFilter] = useState('all')
  const listRef = useRef<HTMLDivElement>(null)
  const names = procs.map((proc) => proc.name)
  const active = filter !== 'all' && names.includes(filter) ? filter : 'all'
  const grouped = useMemo(() => groupByProcess(events), [events])
  const list = active === 'all' ? events : grouped.get(active) ?? []
  const count = useMemo(() => upperBound(list, tick), [list, tick])
  const rows = useMemo(() => {
    const visible: TraceEvent[] = []
    for (let index = count - 1; index >= 0 && visible.length < MAX_ROWS; index--) visible.push(list[index])
    return visible.reverse()
  }, [list, count])

  useEffect(() => {
    if (!playing) return
    const element = listRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [count, active, playing])

  return <aside className="trace">
    <div className="trace-head">
      <SectionHead title="Event trace" caption="A chronological record of process activity. Filter it to follow one process." />
      <div className="trace-tools">
        <select className="trace-select" value={active} onChange={(event: ChangeEvent<HTMLSelectElement>) => setFilter(event.target.value)} aria-label="Filter trace by process">
          <option value="all">All processes</option>
          {names.map((name) => <option value={name} key={name}>{name}</option>)}
        </select>
        <span className="trace-count">{count.toLocaleString()} events</span>
      </div>
    </div>
    <div className="trace-list" ref={listRef}>
      {rows.length === 0 && <div className="queue-empty">No events yet. Press Run to begin.</div>}
      <TraceRows rows={rows} />
    </div>
    <div className="trace-foot"><span>Deterministic replay</span><span>Seed {seed}</span></div>
  </aside>
}
