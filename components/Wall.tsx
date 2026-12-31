import { useEffect, useRef, useState } from 'react'
import { Button, Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { coffeeSize, formatUsd } from '../shared/coffee'
import { CoffeeIcon } from './CupIcon'

type Entry = { name: string; message: string; cents: number; createdAt: string }
type Data = { count: number; totalCents: number; page: number; pages: number; entries: Entry[] }

const RECENT = 5

const coffees = (n: number) => (n === 1 ? 'coffee' : 'coffees')

async function load(page: number): Promise<Data> {
  const res = await fetch(`/api/wall?page=${page}`)
  const data = res.ok ? await res.json() : null
  if (!Array.isArray(data?.entries)) throw new Error('wall unavailable')
  return data
}

// Spans only, so the same content can live inside a button.
function Coffee({ entry }: { entry: Entry }) {
  return (
    <>
      <CoffeeIcon size={coffeeSize(entry.cents)} />
      <span className="amount">{formatUsd(entry.cents)}</span>
      <span className="who">
        <b>{entry.name}</b>
        {entry.message && <span className="msg">{entry.message}</span>}
        <time dateTime={entry.createdAt}>
          {new Date(entry.createdAt).toLocaleDateString('en', { dateStyle: 'medium' })}
        </time>
      </span>
    </>
  )
}

function Popup({ title, isOpen, onClose, children }: { title: string; isOpen: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <ModalOverlay className="overlay" isDismissable isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Modal className="sheet">
        <Dialog>
          <div className="dh">
            <Heading slot="title">{title}</Heading>
            <Button className="x" aria-label="Close" onPress={onClose}>
              ×
            </Button>
          </div>
          {children}
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}

function AllCoffees({ first }: { first: Data }) {
  const [data, setData] = useState(first)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const list = useRef<HTMLUListElement>(null)

  async function go(page: number) {
    if (loading) return
    setLoading(true)
    setError('')
    try {
      setData(await load(page))
      list.current?.scrollIntoView({ block: 'start' })
    } catch {
      setError('Could not load that page. Please try again.')
    }
    setLoading(false)
  }

  return (
    <>
      <ul ref={list} className="all" aria-busy={loading}>
        {data.entries.map((e, i) => (
          <li key={`${e.createdAt}-${i}`} className="coffee">
            <Coffee entry={e} />
          </li>
        ))}
      </ul>
      <p className="err" role="alert">
        {error}
      </p>
      {data.pages > 1 && (
        <nav className="pager" aria-label="Pages">
          <Button className="x" isDisabled={data.page <= 1} onPress={() => go(data.page - 1)}>
            Previous
          </Button>
          <span aria-live="polite">
            Page {data.page} of {data.pages}
          </span>
          <Button className="x" isDisabled={data.page >= data.pages} onPress={() => go(data.page + 1)}>
            Next
          </Button>
        </nav>
      )}
    </>
  )
}

export function Wall() {
  const [wall, setWall] = useState<Data | null>(null)
  const [selected, setSelected] = useState<Entry | null>(null)
  const [all, setAll] = useState(false)

  useEffect(() => {
    load(1)
      .then(setWall)
      .catch(() => {})
  }, [])

  if (!wall?.entries.length) return null
  const more = wall.count - RECENT

  return (
    <section className="wall" aria-labelledby="wall-t">
      <p className="total">
        <b>{wall.count}</b> {coffees(wall.count)} · <b>{formatUsd(wall.totalCents)}</b> in total
      </p>
      <h2 id="wall-t">Coffee Wall</h2>
      <ul className="grid">
        {wall.entries.slice(0, RECENT).map((e, i) => (
          <li key={`${e.createdAt}-${i}`}>
            <Button className="coffee card" onPress={() => setSelected(e)}>
              <Coffee entry={e} />
            </Button>
          </li>
        ))}
        {more > 0 && (
          <li>
            <Button className="card more" onPress={() => setAll(true)}>
              <b>+{more}</b> {coffees(more)}
            </Button>
          </li>
        )}
      </ul>

      <Popup title="Coffee" isOpen={selected !== null} onClose={() => setSelected(null)}>
        {selected && (
          <div className="coffee detail">
            <Coffee entry={selected} />
          </div>
        )}
      </Popup>
      <Popup title="All coffees" isOpen={all} onClose={() => setAll(false)}>
        <AllCoffees first={wall} />
      </Popup>
    </section>
  )
}
