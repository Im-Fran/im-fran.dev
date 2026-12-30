import { useEffect, useState } from 'react'

type Entry = { name: string; message: string; createdAt: string }

export function Wall() {
  const [entries, setEntries] = useState<Entry[]>([])

  useEffect(() => {
    fetch('/api/wall')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => Array.isArray(data) && setEntries(data))
      .catch(() => {})
  }, [])

  if (!entries.length) return null
  return (
    <section className="wall" aria-labelledby="wall-t">
      <h2 id="wall-t">Coffee wall</h2>
      <ul>
        {entries.map((e, i) => (
          <li key={`${e.createdAt}-${i}`} className="b">
            <b>{e.name}</b>
            {e.message && <p>{e.message}</p>}
            <time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleDateString('en', { dateStyle: 'medium' })}</time>
          </li>
        ))}
      </ul>
    </section>
  )
}
