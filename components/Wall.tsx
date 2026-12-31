import { useEffect, useState } from 'react'
import { coffeeSize, formatUsd } from '../shared/coffee'
import { CoffeeIcon } from './CupIcon'

type Data = {
  count: number
  totalCents: number
  entries: { name: string; message: string; cents: number; createdAt: string }[]
}

export function Wall() {
  const [wall, setWall] = useState<Data | null>(null)

  useEffect(() => {
    fetch('/api/wall')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => Array.isArray(data?.entries) && setWall(data))
      .catch(() => {})
  }, [])

  if (!wall?.entries.length) return null
  return (
    <section className="wall" aria-labelledby="wall-t">
      <p className="total">
        <b>{wall.count}</b> {wall.count === 1 ? 'coffee' : 'coffees'} · <b>{formatUsd(wall.totalCents)}</b> in total
      </p>
      <h2 id="wall-t">Coffee Wall</h2>
      <ul>
        {wall.entries.map((e, i) => (
          <li key={`${e.createdAt}-${i}`} className="b">
            <CoffeeIcon size={coffeeSize(e.cents)} />
            <div className="who">
              <b>{e.name}</b>
              {e.message && <p>{e.message}</p>}
              <time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleDateString('en', { dateStyle: 'medium' })}</time>
            </div>
            <span className="amount">{formatUsd(e.cents)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
