import { type FormEvent, type MouseEvent, useEffect, useRef, useState } from 'react'
import { couponPercent, MAX_MESSAGE, MAX_NAME, parseCents } from '../shared/coffee'
import { PLUGINS } from '../shared/plugins'
import { PayPal } from './icons'

const PRESETS = ['3', '5', '10', '20']
const DEFAULT = '5'

export function CoffeeDialog() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [preset, setPreset] = useState(DEFAULT)
  const [custom, setCustom] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [resourceId, setResourceId] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const typed = custom.trim()
  const amount = typed || preset
  const cents = parseCents(amount)
  const percent = cents ? couponPercent(cents) : 0
  const ready = cents !== null && (!percent || resourceId !== '') && !sending

  // Coming back from PayPal with the browser's back button restores the page from cache.
  useEffect(() => {
    const reset = () => setSending(false)
    addEventListener('pageshow', reset)
    return () => removeEventListener('pageshow', reset)
  }, [])

  function open(e: MouseEvent) {
    e.preventDefault()
    setError('')
    dialog.current?.showModal()
  }

  // Clicks on the backdrop report the dialog itself as target, so check the coordinates.
  function closeOnBackdrop(e: MouseEvent<HTMLDialogElement>) {
    if (e.target !== e.currentTarget) return
    const r = e.currentTarget.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      e.currentTarget.close()
    }
  }

  async function pay(e: FormEvent) {
    e.preventDefault()
    if (!ready) return
    setSending(true)
    setError('')
    try {
      const res = await fetch('/api/coffee', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount, name, message, resourceId: percent ? Number(resourceId) : undefined }),
      })
      const data = (await res.json()) as { url?: string; error?: string }
      if (!data.url) throw new Error(data.error)
      location.assign(data.url)
    } catch (err) {
      setError((err instanceof Error && err.message) || 'Could not reach PayPal. Please try again.')
      setSending(false)
    }
  }

  return (
    <>
      <a className="b api pp" href="#coffee" onClick={open}>
        <i>
          <PayPal />
        </i>
        <span>
          <b>Buy me a coffee</b>
          <small>With PayPal, from US$3</small>
        </span>
      </a>

      <dialog ref={dialog} aria-labelledby="pay-t" onClick={closeOnBackdrop}>
        <div className="dh">
          <h2 id="pay-t">Buy me a coffee</h2>
          <button type="button" className="x" aria-label="Close" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </div>
        <form onSubmit={pay}>
          <div className="am">
            {PRESETS.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={!typed && preset === v}
                onClick={() => {
                  setPreset(v)
                  setCustom('')
                }}
              >
                US${v}
              </button>
            ))}
          </div>
          <label htmlFor="other">Custom amount (USD)</label>
          <input
            id="other"
            inputMode="decimal"
            autoComplete="off"
            placeholder="e.g. 7.50"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
          <p className="perk">
            {percent ? `Includes a ${percent}% off coupon for one plugin.` : 'From US$5: 40% off a plugin. From US$20: 80%.'}
          </p>

          {percent > 0 && (
            <>
              <label htmlFor="plugin">Plugin for your coupon</label>
              <select id="plugin" required value={resourceId} onChange={(e) => setResourceId(e.target.value)}>
                <option value="">Choose a plugin</option>
                {PLUGINS.map((p) => (
                  <option key={p.resourceId} value={p.resourceId}>
                    {p.name}
                  </option>
                ))}
              </select>
            </>
          )}

          <label htmlFor="name">Name (optional)</label>
          <input id="name" maxLength={MAX_NAME} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} />
          <label htmlFor="message">Message (optional)</label>
          <textarea id="message" rows={3} maxLength={MAX_MESSAGE} value={message} onChange={(e) => setMessage(e.target.value)} />
          <p className="note">Your name and message will be public. Your email will not.</p>

          <p className="err" role="alert">
            {typed && cents === null ? 'Choose an amount between US$3 and US$500.' : error}
          </p>
          <button type="submit" className="go" disabled={!ready}>
            {sending ? 'Opening PayPal…' : cents ? `Pay US$${cents / 100} with PayPal` : 'Pay with PayPal'}
          </button>
        </form>
      </dialog>
    </>
  )
}
