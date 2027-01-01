import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components'
import avatar from '../../assets/images/avatar.png'
import { DevBadge } from '../../components/DevBadge'
import { Hash, Hexagon, Lock } from '../../components/icons'
import { SupporterEmblem } from '../../components/SupporterEmblem'
import { PRICE_LABEL } from '../../shared/supporter'
import '../style.css'

type State =
  | { user: null }
  | { user: { id: string; name: string }; status: 'none' | 'pending' | 'suspended' | 'active' | 'cancelled'; until: string | null; roleOk: boolean }

const UNREACHABLE = 'We could not reach the server. Please try again.'
// Back from PayPal, the payment can take a few seconds to show: look again this many times before asking.
const RECHECKS = 5

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { dateStyle: 'long' })

function Step({ n, title, text, done, current, children }: { n: number; title: string; text: string; done: boolean; current: boolean; children: ReactNode }) {
  return (
    <li className={current ? 'step now' : done ? 'step done' : 'step'} aria-current={current ? 'step' : undefined}>
      <span className="num" aria-hidden="true">
        {n}
      </span>
      <h2>{title}</h2>
      <p>{text}</p>
      {children}
    </li>
  )
}

const later = (text: string) => (
  <span className="later">
    <Lock />
    {text}
  </span>
)

const pendingNote = (text: string) => <span className="later">{text}</span>

export default function Page() {
  const [state, setState] = useState<State | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [returned, setReturned] = useState(false)
  const [notice, setNotice] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const [asking, setAsking] = useState(false)
  const [rechecks, setRechecks] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  // Only the latest answer counts: a background check must not undo what was pressed while it was on its way.
  const latest = useRef(0)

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
    async (pressed?: 'retry' | 'check', quiet = false) => {
      const mine = ++latest.current
      setNotice('')
      // A background check leaves the buttons alone.
      if (!quiet) setBusy('load')
      try {
        // PayPal comes back with ?subscription_id=, which the server checks against the session.
        const data: State = await request(`/api/supporter${location.search}`)
        if (mine !== latest.current) return
        setState(data)
        setError('') // only now, so "Try again" stays in place while it retries
        // "Check again" stays only while still waiting; otherwise the pressed button is gone.
        const stays = pressed === 'check' && data.user && (data.status === 'pending' || (data.status === 'none' && location.search.includes('subscription_id')))
        if (pressed && !stays) heading.current?.focus()
      } catch (e) {
        if (mine !== latest.current) return
        fail(e)
      }
      if (!quiet) setBusy('')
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

  async function act(name: 'subscribe' | 'cancel' | 'logout' | 'recheck') {
    if (busy) return
    latest.current++
    setBusy(name)
    setError('')
    setNotice('')
    try {
      const data = await request(name === 'logout' ? '/api/auth/logout' : `/api/supporter/${name}`, 'POST')
      if (name === 'subscribe') return location.assign(data.url)
      setState(data)
      setReturned(false)
      if (name === 'cancel' && data.status === 'none') setNotice('Subscription cancelled.')
      if (name === 'recheck' && (data.status === 'active' || data.status === 'cancelled')) setNotice('Your Supporter role is on your Discord account.')
      // The button that was pressed is gone, except "Re-Check Status": keep the focus on the page.
      if (name !== 'recheck') heading.current?.focus()
    } catch (e) {
      fail(e)
    }
    setBusy('')
  }

  const user = state?.user ? state : null
  const supporter = user?.status === 'active' || user?.status === 'cancelled'
  const waiting = user?.status === 'pending' || (user?.status === 'none' && returned)
  const offer = (user?.status === 'none' && !returned) || user?.status === 'suspended'

  const loading = !state && !error
  const processing = returned && !error && (loading || (waiting && rechecks < RECHECKS))

  useEffect(() => {
    if (!processing || !state || busy) return
    // Counted once the answer is in, so "Processing…" lasts through the last one.
    const timer = setTimeout(() => void load(undefined, true).then(() => setRechecks((n) => n + 1)), 3000)
    return () => clearTimeout(timer)
  }, [processing, state, busy, rechecks, load])

  // The channels only open once the role is really on the account.
  const open = supporter && Boolean(user?.roleOk)
  const channel = open ? <Hash /> : <Lock />

  return (
    <main className="sup">
      <DevBadge />
      <a className="back" href="/">
        Back to home
      </a>
      <div className="server">
        <header className="crest">
          <SupporterEmblem />
        </header>

        <section className="stage">
          <h1 ref={heading} tabIndex={-1}>
            {supporter ? 'You are a Supporter' : 'Become a Supporter'}
          </h1>
          <p>{PRICE_LABEL} gets you the Supporter role and its private channels on my Discord server.</p>

          <div className="status" aria-live="polite">
            {!state && !error && <p>Loading…</p>}
            {user?.status === 'active' && user.until && <p>Renews on {day(user.until)}.</p>}
            {user?.status === 'cancelled' && user.until && <p>Cancelled. You keep access until {day(user.until)}.</p>}
            {user && !user.roleOk && <p>Your role is delayed. It is retried automatically; signing out and in again also adds you back to my server.</p>}
            {user?.status === 'suspended' && <p>Your last payment failed, so the role was removed. Subscribe again to get it back.</p>}
            {waiting && <p>{processing || busy === 'load' ? 'Confirming your subscription…' : 'No payment confirmation from PayPal yet.'}</p>}
            {busy === 'cancel' && <p>Cancelling your subscription…</p>}
            {notice && <p>{notice}</p>}
            {error && <p className="err">{error}</p>}
          </div>

          {!state && !unavailable && error && (
            <Button className="go" isPending={busy === 'load'} onPress={() => void load('retry')}>
              Try again
            </Button>
          )}

          {(state || loading) && (
            <ol className="steps">
              <Step n={1} title="Sign in" text="With Discord. This also adds you to my server." done={Boolean(user) || processing} current={Boolean(state) && !user}>
                {user || processing ? (
                  <span className="ok">Done</span>
                ) : state ? (
                  <a className="go" href="/api/auth/discord">
                    Sign in with Discord
                  </a>
                ) : (
                  pendingNote('Loading…')
                )}
              </Step>
              <Step n={2} title="Subscribe" text={`${PRICE_LABEL} with PayPal, until you cancel.`} done={supporter} current={processing || offer || waiting || user?.status === 'pending'}>
                {supporter && <span className="ok">Done</span>}
                {processing ? (
                  pendingNote('Processing…')
                ) : loading ? (
                  pendingNote('Loading…')
                ) : (
                  state && !state.user && later('After step 1')
                )}
                {waiting && !processing && (
                  <Button
                    className="go"
                    isPending={busy === 'load'}
                    onPress={() => {
                      setRechecks(RECHECKS) // asked by hand, so the button stays
                      void load('check')
                    }}
                  >
                    {busy === 'load' ? 'Checking…' : 'Check again'}
                  </Button>
                )}
                {offer && (
                  <Button className="go" isPending={busy === 'subscribe'} onPress={() => void act('subscribe')}>
                    {busy === 'subscribe' ? 'Opening PayPal…' : 'Subscribe'}
                  </Button>
                )}
              </Step>
              <Step n={3} title="Get the role" text="The supporter channels open for you." done={open} current={supporter && !open}>
                {supporter ? (
                  <div className="actions">
                    {open ? (
                      <a className="go" href="/discord">
                        Open Discord
                      </a>
                    ) : (
                      later('Role delayed')
                    )}
                    <Button className="x" isPending={busy === 'recheck'} isDisabled={Boolean(busy) && busy !== 'recheck'} onPress={() => void act('recheck')}>
                      {busy === 'recheck' ? 'Checking…' : 'Re-Check Status'}
                    </Button>
                  </div>
                ) : processing ? (
                  pendingNote('Processing…')
                ) : loading ? (
                  pendingNote('Loading…')
                ) : (
                  later('After step 2')
                )}
              </Step>
            </ol>
          )}

          <div className="perks">
            <p id="channels">Supporters only</p>
            <ul aria-labelledby="channels">
              {['supporters-lounge', 'private channels'].map((name) => (
                <li key={name}>
                  {channel}
                  <span>{name}</span>
                  <span className="sr">{open ? ' (open to you)' : ' (locked)'}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="msg">
            <div className="hw">
              <Hexagon fill="#0f232d" stroke="#35d0ba" width={22} />
              <img className="av" src={avatar} width={614} height={640} alt="" />
            </div>
            <p>
              <b>LittleFran</b>’s welcome in #supporters-lounge
              <br />
              Welcome <span className="at">@{user?.user.name ?? 'you'}</span>, our newest Supporter! ☕
            </p>
          </div>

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
            <div className="me">
              <p>Signed in as {user.user.name}.</p>
              <Button className="x" isPending={busy === 'logout'} isDisabled={Boolean(busy) && busy !== 'logout'} onPress={() => void act('logout')}>
                Sign out
              </Button>
            </div>
          )}
        </section>
      </div>
      <p className="note">
        Renews every month until you cancel. Signing in also adds you to my Discord server. See the <a href="/terms">Terms</a> and the{' '}
        <a href="/privacy">Privacy Policy</a>.
      </p>
    </main>
  )
}
