import { type FormEvent, useEffect, useRef, useState } from 'react'
import {
  Button,
  Dialog,
  DialogTrigger,
  FieldError,
  Form,
  Heading,
  Input,
  Label,
  Modal,
  ModalOverlay,
  Radio,
  RadioGroup,
  TextArea,
  TextField,
} from 'react-aria-components'
import { couponPercent, formatUsd, MAX_MESSAGE, MAX_NAME, parseCents } from '../shared/coffee'
import { PayPal } from './icons'
import { PluginSelect } from './PluginSelect'

const PRESETS = ['3', '5', '10', '20']
const DEFAULT = '5'
const UNREACHABLE = 'Could not reach PayPal. Please try again.'
const BAD_AMOUNT = 'Choose an amount between US$3 and US$500.'

export function CoffeeDialog() {
  const [isOpen, setOpen] = useState(false)
  const [preset, setPreset] = useState(DEFAULT)
  const [custom, setCustom] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [resourceId, setResourceId] = useState<number | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const open = useRef(isOpen)
  open.current = isOpen

  const typed = custom.trim()
  const amount = typed || preset
  const cents = parseCents(amount)
  const percent = cents ? couponPercent(cents) : 0

  // Coming back from PayPal with the browser's back button restores the page from cache.
  useEffect(() => {
    const reset = () => setSending(false)
    addEventListener('pageshow', reset)
    return () => removeEventListener('pageshow', reset)
  }, [])

  // Only runs once every field is valid: React Aria shows the errors otherwise.
  async function pay(e: FormEvent) {
    e.preventDefault()
    if (sending) return
    setSending(true)
    setError('')
    let data: { url?: string; error?: string } = {}
    try {
      const res = await fetch('/api/coffee', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount, name, message, resourceId: percent ? resourceId : undefined }),
      })
      data = await res.json()
    } catch {
      // Offline or a non-JSON error page: the generic message below is more useful than the exception.
    }
    // Closing the dialog cancels the redirect.
    if (data.url && open.current) return location.assign(data.url)
    if (!data.url) setError(data.error ?? UNREACHABLE)
    setSending(false)
  }

  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={setOpen}>
      <Button className="b api pp" onPress={() => setError('')}>
        <i>
          <PayPal />
        </i>
        <span>
          <b>Buy me a coffee</b>
          <small>With PayPal, from US$3</small>
        </span>
      </Button>

      <ModalOverlay className="overlay" isDismissable>
        <Modal className="sheet">
          <Dialog>
            <div className="dh">
              <Heading slot="title">Buy me a coffee</Heading>
              <Button className="x" aria-label="Close" onPress={() => setOpen(false)}>
                ×
              </Button>
            </div>
            <Form onSubmit={pay}>
              <RadioGroup
                className="am"
                aria-label="Amount"
                orientation="horizontal"
                value={typed ? null : preset}
                onChange={(v) => {
                  setPreset(v)
                  setCustom('')
                }}
              >
                {PRESETS.map((v) => (
                  <Radio key={v} value={v} className="chip">
                    US${v}
                  </Radio>
                ))}
              </RadioGroup>

              <TextField
                className="field"
                inputMode="decimal"
                autoComplete="off"
                value={custom}
                onChange={setCustom}
                validate={(v) => (!v.trim() || parseCents(v) !== null ? true : BAD_AMOUNT)}
              >
                <Label>Custom amount (US$3 to 500)</Label>
                <Input placeholder="e.g. 7.50" />
                <FieldError className="err" />
              </TextField>
              <p className="perk" aria-live="polite">
                {percent ? `Includes a ${percent}% off coupon for one plugin.` : 'From US$5: 40% off a plugin. From US$20: 80%.'}
              </p>

              {percent > 0 && <PluginSelect value={resourceId} onChange={setResourceId} percent={percent} />}

              <TextField className="field" maxLength={MAX_NAME} autoComplete="nickname" value={name} onChange={setName}>
                <Label>Name (optional)</Label>
                <Input />
              </TextField>
              <TextField className="field" maxLength={MAX_MESSAGE} value={message} onChange={setMessage}>
                <Label>Message (optional)</Label>
                <TextArea rows={3} />
              </TextField>
              <p className="note">
                Your name, message and amount will be public. Your email will not. <a href="/privacy" target="_blank">Privacy Policy</a>
              </p>

              <p className="err" role="alert">
                {error}
              </p>
              <Button type="submit" className="go" isPending={sending}>
                {sending ? 'Opening PayPal…' : cents ? `Pay ${formatUsd(cents)} with PayPal` : 'Pay with PayPal'}
              </Button>
            </Form>
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  )
}
