'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Input } from '@/components/ui/field'
import { Avatar } from '@/components/ui/avatar'
import { WHO_MIN_CHARS, whoTerm, type TeamWhoOption } from '@/lib/team/who-search'

// THE "WHO" BOX ON /admin/team "Add someone" (owner 2026-12-16: "Why isn't this auto searching users?").
// A combobox (WAI-ARIA 1.2 list autocomplete): type a name, @handle or email and matching people drop down.
// Arrow keys move, Enter or a click picks (the box then holds their @handle, or the email for someone with no
// account), Escape closes. The form still posts the plain text, so a typed email with no match works as before.

const DEBOUNCE_MS = 200

export function TeamWhoPicker({
  search,
  label = 'Who',
}: {
  search: (query: string) => Promise<TeamWhoOption[]>
  label?: string
}) {
  const inputId = useId()
  const listId = `${inputId}-list`
  const [value, setValue] = useState('')
  const [options, setOptions] = useState<TeamWhoOption[]>([])
  const [searched, setSearched] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)
  const [picked, setPicked] = useState<string | null>(null)

  const term = whoTerm(value)

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  // Search from the keystroke, not an effect: each new keystroke cancels the last wait, and a slow
  // answer for old text never overwrites a newer one.
  function lookUp(next: string) {
    if (timer.current) clearTimeout(timer.current)
    const mine = ++seq.current
    const nextTerm = whoTerm(next)
    if (!nextTerm) {
      setOptions([])
      setSearched(null)
      setBusy(false)
      return
    }
    setBusy(true)
    timer.current = setTimeout(() => {
      search(next)
        .then((res) => {
          if (seq.current !== mine) return
          setOptions(res)
          setSearched(nextTerm)
          setActive(res.length ? 0 : -1)
        })
        .catch(() => {
          if (seq.current !== mine) return
          setOptions([])
          setSearched(nextTerm)
        })
        .finally(() => {
          if (seq.current === mine) setBusy(false)
        })
    }, DEBOUNCE_MS)
  }

  const showList = open && !!term && picked !== value && (options.length > 0 || searched === term)

  function pick(o: TeamWhoOption) {
    if (timer.current) clearTimeout(timer.current)
    seq.current++
    setBusy(false)
    setPicked(o.value)
    setValue(o.value)
    setOpen(false)
    setActive(-1)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      if (options.length) setActive((i) => (i + 1) % options.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      if (options.length) setActive((i) => (i <= 0 ? options.length - 1 : i - 1))
    } else if (e.key === 'Enter' && showList && active >= 0 && options[active]) {
      // Picking from an open list never submits the form; a second Enter does.
      e.preventDefault()
      pick(options[active])
    } else if (e.key === 'Escape' && showList) {
      e.preventDefault()
      setOpen(false)
    }
  }

  const status = !term
    ? ''
    : busy
      ? 'Searching'
      : searched === term
        ? options.length
          ? `${options.length} ${options.length === 1 ? 'person' : 'people'} found. Use the up and down arrows to choose.`
          : 'No one found. An email address still works: they join as a CRM contact.'
        : ''

  return (
    <div className="field relative">
      <label htmlFor={inputId} className="mu-label">
        {label}
      </label>
      <Input
        id={inputId}
        name="who"
        required
        autoComplete="off"
        spellCheck={false}
        placeholder="Name, @handle or email"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        aria-describedby={`${listId}-status`}
        value={value}
        onChange={(e) => {
          setPicked(null)
          setValue(e.target.value)
          setOpen(true)
          lookUp(e.target.value)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      <span id={`${listId}-status`} role="status" aria-live="polite" className="sr-only">
        {value.trim() && !term ? `Type at least ${WHO_MIN_CHARS} letters to search` : status}
      </span>
      <ul
        id={listId}
        role="listbox"
        aria-label="People"
        hidden={!showList}
        className="absolute left-0 top-full z-20 mt-1 max-h-72 w-[min(22rem,90vw)] overflow-auto rounded-control border border-border bg-surface-elevated py-1 text-body-sm shadow-pop"
      >
        {options.map((o, i) => (
          <li
            key={o.value}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            // mousedown, not click: the input's blur would close the list before a click lands.
            onMouseDown={(e) => {
              e.preventDefault()
              pick(o)
            }}
            onMouseEnter={() => setActive(i)}
            className={`flex cursor-pointer items-center gap-3 px-3 py-2 ${i === active ? 'bg-primary-bg text-text' : 'text-text'}`}
          >
            <Avatar src={o.avatarUrl} name={o.name} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{o.name}</span>
              <span className="block truncate text-meta text-muted">{o.hint}</span>
            </span>
            {o.onTeam && <span className="shrink-0 text-meta text-subtle">On the Team</span>}
          </li>
        ))}
        {options.length === 0 && searched === term && (
          <li role="presentation" className="px-3 py-2 text-muted">
            No one found. An email address still works.
          </li>
        )}
      </ul>
    </div>
  )
}
