'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import css from './sales.module.css'

export function Checklist({ items }: { items: readonly string[] }) {
  const [title, ...tasks] = items
  const [done, mark] = useState<boolean[]>([])
  const text = [title, '', ...tasks.map((task, i) => (done[i] ? '[x] ' : '[ ] ') + task)].join('\n')
  return (
    <fieldset className={css.list}>
      <legend>{title}</legend>
      {tasks.map((task, i) => (
        <Checkbox
          key={task}
          label={task}
          checked={!!done[i]}
          onChange={(e) => {
            const active = e.currentTarget.checked
            mark((prev) => tasks.map((_, j) => (j === i ? active : !!prev[j])))
          }}
        />
      ))}
      <div className={css.ctas}>
        <span role="status">
          {done.filter(Boolean).length} of {tasks.length} checked
        </span>
        <a
          className={css.link}
          href={'data:text/plain;charset=utf-8,' + encodeURIComponent(text)}
          download={title + '.txt'}
        >
          Save checklist <Download size={17} aria-hidden />
        </a>
      </div>
    </fieldset>
  )
}
