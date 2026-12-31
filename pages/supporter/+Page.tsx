import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { DevBadge } from '../../components/DevBadge'
import { PRICE_LABEL } from '../../shared/supporter'
import '../style.css'

type State =
  | { user: null }
  | { user: { id: string; name: string }; status: 'none' | 'pending' | 'suspended' | 'active' | 'cancelled'; until: string | null; roleOk: boolean }

const UNREACHABLE = 'We could not reach the server. Please try again.'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { dateStyle: 'long' })

export default function Page() {
  const [state, setState] = useState<State | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [returned, setReturned] = useState(false)
  const [notice, setNotice] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const [asking, setAsking] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)

  const fail = useCallback((e: unknown) => {
    // A request that never got a JSON answer throws TypeError or SyntaxError.
    setError(e instanceof TypeError || e instanceof SyntaxError ? UNREACHABLE : (e as Error).message)
  }, [])

  const request = useCallback(async (path: string, method = 'GET') => {
    const res = await fetch(path, { method })
    const data = await res.json()
    if (res.ok) return data
    if (res.status === 401) {
      setState({ user: null }) // the session ran out: offer sign-in again
      heading.current?.focus() // the pressed button is gone
    }
    if (res.status === 503) setUnavailable(true)
    throw new Error(data.error ?? UNREACHABLE)
  }, [])

  const load = useCallback(
    async (pressed = false) => {
      setNotice('')
      setBusy('load')
      try {
        // PayPal comes back with ?subscription_id=, which the server checks against the session.
        const data: State = await request(`/api/supporter${location.search}`)
        setState(data)
        setError('') // only now, so "Try again" stays in place while it retries
        // "Check again" stays only while still waiting; otherwise the pressed button is gone.
        const stays = data.user && (data.status === 'pending' || (data.status === 'none' && location.search.includes('subscription_id')))
        if (pressed && !stays) heading.current?.focus()
      } catch (e) {
        fail(e)
      }
      setBusy('')
    },
    [request, fail],
  )

  useEffect(() => {
    const query = new URLSearchParams(location.search)
    setReturned(query.has('subscription_id') && !query.has('checkout'))
    void load().then(() => {
      if (query.get('error') === 'signin') setError('Sign-in did not finish. Please try again.')
    })
    // Coming back from PayPal with the browser's back button restores the page from cache.
    const reset = () => setBusy('')
    addEventListener('pageshow', reset)
    return () => removeEventListener('pageshow', reset)
  }, [load])

  async function act(name: 'subscribe' | 'cancel' | 'logout') {
    if (busy) return
    setBusy(name)
    setError('')
    setNotice('')
    try {
      const data = await request(name === 'logout' ? '/api/auth/logout' : `/api/supporter/${name}`, 'POST')
      if (name === 'subscribe') return location.assign(data.url)
      setState(data)
      setReturned(false)
      if (name === 'cancel' && data.status === 'none') setNotice('Subscription cancelled.')
      // The button that was pressed is gone: keep the focus on the page.
      heading.current?.focus()
    } catch (e) {
      fail(e)
    }
    setBusy('')
  }

  const user = state?.user ? state : null
  const supporter = user?.status === 'active' || user?.status === 'cancelled'
  const waiting = user?.status === 'pending' || (user?.status === 'none' && returned)
  const offer = (user?.status === 'none' && !returned) || user?.status === 'suspended'

  return (
    <main className="thanks">
      <DevBadge />
      <section className="b">
        <h1 ref={heading} tabIndex={-1}>
          {supporter ? 'You are a Supporter' : 'Become a Supporter'}
        </h1>
        <p>{PRICE_LABEL} gets you the Supporter role and its private channels on my Discord server.</p>

        <div className="status" aria-live="polite">
          {!state && !error && <p>Loading…</p>}
          {user && <p>Signed in as {user.user.name}.</p>}
          {user?.status === 'active' && user.until && <p>Renews on {day(user.until)}.</p>}
          {user?.status === 'cancelled' && user.until && <p>Cancelled. You keep access until {day(user.until)}.</p>}
          {user && !user.roleOk && <p>Your role is delayed. It is retried automatically; signing out and in again also adds you back to my server.</p>}
          {user?.status === 'suspended' && <p>Your last payment failed, so the role was removed. Subscribe again to get it back.</p>}
          {waiting && <p>{busy === 'load' ? 'Confirming your subscription…' : 'No payment confirmation from PayPal yet.'}</p>}
          {busy === 'cancel' && <p>Cancelling your subscription…</p>}
          {notice && <p>{notice}</p>}
          {error && <p className="err">{error}</p>}
        </div>

        {!state && !unavailable && error && (
          <Button className="go" isPending={busy === 'load'} onPress={() => void load(true)}>
            Try again
          </Button>
        )}
        {state && !state.user && (
          <>
            <a className="go" href="/api/auth/discord">
              Sign in with Discord
            </a>
            <p className="note">
              Signing in also adds you to my Discord server. See the <a href="/privacy">Privacy Policy</a>.
            </p>
          </>
        )}
        {waiting && (
          <Button className="go" isPending={busy === 'load'} onPress={() => void load(true)}>
            {busy === 'load' ? 'Checking…' : 'Check again'}
          </Button>
        )}
        {offer && (
          <>
            <Button className="go" isPending={busy === 'subscribe'} onPress={() => void act('subscribe')}>
              {busy === 'subscribe' ? 'Opening PayPal…' : `Subscribe · ${PRICE_LABEL}`}
            </Button>
            <p className="note">
              Renews every month until you cancel. See the <a href="/terms">Terms</a> and the <a href="/privacy">Privacy Policy</a>.
            </p>
          </>
        )}
        {(user?.status === 'active' || user?.status === 'pending') && (
          <DialogTrigger isOpen={asking} onOpenChange={setAsking}>
            <Button className="x" isPending={busy === 'cancel'} isDisabled={Boolean(busy) && busy !== 'cancel'}>
              {busy === 'cancel' ? 'Cancelling…' : 'Cancel subscription'}
            </Button>
            <ModalOverlay className="overlay" isDismissable>
              <Modal className="sheet">
                <Dialog role="alertdialog" aria-describedby="cancel-effect">
                  <Heading slot="title">Cancel your subscription?</Heading>
                  <p id="cancel-effect">{user.until ? `You keep the role until ${day(user.until)}.` : 'No payment has been confirmed, so you will not get the role.'}</p>
                  <div className="choices">
                    <Button className="x" autoFocus onPress={() => setAsking(false)}>
                      Keep it
                    </Button>
                    <Button
                      className="x danger"
                      onPress={() => {
                        setAsking(false)
                        void act('cancel')
                      }}
                    >
                      Cancel subscription
                    </Button>
                  </div>
                </Dialog>
              </Modal>
            </ModalOverlay>
          </DialogTrigger>
        )}
        {user && (
          <Button className="x" isPending={busy === 'logout'} isDisabled={Boolean(busy) && busy !== 'logout'} onPress={() => void act('logout')}>
            Sign out
          </Button>
        )}
        <a className="back" href="/">
          Back to home
        </a>
      </section>
    </main>
  )
}
