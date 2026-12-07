import type { ReactNode } from 'react'

interface Props {
  title: string
  note?: string
  caption?: string
  aside?: ReactNode
}

export function SectionHead({ title, note, caption, aside }: Props) {
  return (
    <>
      <div className="section-head">
        <h2>{title}</h2>
        <span className="rule" />
        {aside ?? (note ? <span className="head-note">{note}</span> : null)}
      </div>
      {caption ? <p className="panel-caption">{caption}</p> : null}
    </>
  )
}
