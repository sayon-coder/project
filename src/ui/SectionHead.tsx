import type { ReactNode } from 'react'

interface Props { title: string; note?: string; caption?: string; aside?: ReactNode }

export function SectionHead({ title, note, caption, aside }: Props) {
  return (
    <>
      <div className="section-head">
        <div><h2>{title}</h2>{note && <span className="section-note">{note}</span>}</div>
        {aside && <div className="section-aside">{aside}</div>}
      </div>
      {caption && <p className="panel-caption">{caption}</p>}
    </>
  )
}
