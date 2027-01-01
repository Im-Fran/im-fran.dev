import { type FormEvent, useEffect, useState } from 'react'
import { Button, Dialog, DialogTrigger, FieldError, Form, Heading, Input, Label, Modal, ModalOverlay, TextField } from 'react-aria-components'
import { DevBadge } from '../../components/DevBadge'
import { day } from '../../components/supporter/types'
import '../style.css'

type Grant = { id: string; discordId: string; name: string | null; startsAt: string; until: string; note: string; live: boolean }

const UNREACHABLE = 'We could not reach the server. Please try again.'

export default function Page() {
  // null: loading. 'denied': not the admin, or not signed in.
  const [grants, setGrants] = useState<Grant[] | 'denied' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState(0)

  async function request(path: string, body?: unknown) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const res = await fetch(`/api/admin/${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : undefined)
      const data = await res.json()
      if (res.ok) {
        setGrants(data.grants)
        return true
      }
      if (res.status === 404 && !body) setGrants('denied')
      else setError(data.error)
    } catch {
      setError(UNREACHABLE)
    } finally {
      setBusy(false)
    }
    return false
  }

  useEffect(() => {
    void request('grants')
  }, [])

  async function give(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    if (await request('grants', { ...fields, months: Number(fields.months) })) {
      setForm((n) => n + 1) // empty again, so a second press cannot give it twice
      setNotice('Subscription given.')
    }
  }

  return (
    <main className="sup">
      <DevBadge />
      <a className="back" href="/">
        Back to home
      </a>
      <h1>Admin</h1>
      <div className="panes">
        {grants === null && !error && <p>Loading…</p>}
        {grants === 'denied' && (
          <p>
            Nothing here for you. If this is your account, <a href="/supporter">sign in on the Supporter page</a> first.
          </p>
        )}
        <div className="status" aria-live="polite">
          {notice && <p>{notice}</p>}
          {error && <p className="err">{error}</p>}
        </div>
        {Array.isArray(grants) && (
          <>
            <section className="block">
              <h2>Give a subscription</h2>
              <Form key={form} onSubmit={give}>
                <TextField className="field" name="discordId" isRequired pattern="\d{17,20}" inputMode="numeric">
                  <Label>Discord ID</Label>
                  <Input />
                  <FieldError className="err" />
                </TextField>
                <TextField className="field" name="months" type="number" defaultValue="1" isRequired>
                  <Label>Months (1 to 24)</Label>
                  <Input min={1} max={24} step={1} />
                  <FieldError className="err" />
                </TextField>
                <TextField className="field" name="note" maxLength={100}>
                  <Label>Note (cash, gift…)</Label>
                  <Input />
                </TextField>
                <TextField className="field" name="email" type="email" maxLength={254}>
                  <Label>Email (optional, if they have none saved)</Label>
                  <Input />
                  <FieldError className="err" />
                </TextField>
                <Button className="x" type="submit" isPending={busy}>
                  {busy ? 'Working…' : 'Give'}
                </Button>
              </Form>
            </section>
            <section className="block">
              <h2>Given</h2>
              {!grants.length && <p>Nothing yet.</p>}
              <ul className="grants">
                {grants.map((g) => (
                  <li key={g.id}>
                    <p>
                      <b>{g.name ?? g.discordId}</b>
                      {g.name && <small> {g.discordId}</small>}
                      <br />
                      {day(g.startsAt)} to {day(g.until)}
                      {!g.live && ' (ended)'}
                      {g.note && ` · ${g.note}`}
                    </p>
                    {g.live && (
                      <DialogTrigger>
                        <Button className="x danger" isDisabled={busy}>
                          End now
                        </Button>
                        <ModalOverlay className="overlay" isDismissable>
                          <Modal className="sheet">
                            <Dialog role="alertdialog" aria-describedby={`end-${g.id}`}>
                              {({ close }) => (
                                <>
                                  <Heading slot="title">End this subscription?</Heading>
                                  <p id={`end-${g.id}`}>{g.name ?? g.discordId} loses the role and the months still to come. Accesses already given stay.</p>
                                  <div className="choices">
                                    <Button className="x" autoFocus onPress={close}>
                                      Keep it
                                    </Button>
                                    <Button
                                      className="x danger"
                                      onPress={() => {
                                        close()
                                        void request('grants/end', { id: g.id })
                                      }}
                                    >
                                      End now
                                    </Button>
                                  </div>
                                </>
                              )}
                            </Dialog>
                          </Modal>
                        </ModalOverlay>
                      </DialogTrigger>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </main>
  )
}
