import { useCallback, useEffect, useRef, useState } from 'react'
import { DevBadge } from '../../components/DevBadge'
import '../style.css'

const CONTACT = 'https://voxel.shop/user/6851'

type Result = {
  status: 'paid' | 'pending' | 'failed'
  percent: number
  coupon: string | null
  plugin: string | null
  emailed: boolean
}

export default function Page() {
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const [canRetry, setCanRetry] = useState(false)
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState(false)
  const started = useRef(false)

  const capture = useCallback(async () => {
    setError('')
    setChecked(false)
    setChecking(true)
    const token = new URLSearchParams(location.search).get('token')
    if (!token) return setError('There is no order to confirm here.')
    try {
      const res = await fetch('/api/coffee/capture', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const data = (await res.json()) as Result & { error?: string }
      if (!res.ok) {
        setCanRetry(res.status >= 500)
        return setError(data.error ?? 'Something went wrong.')
      }
      setResult(data)
    } catch {
      setCanRetry(true)
      setError('We could not reach the server. You will not be charged twice if you try again.')
    } finally {
      setChecking(false)
      setChecked(true)
    }
  }, [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    void capture().then(() => setChecked(false))
  }, [capture])

  const recheck = (
    <>
      <button type="button" className="go" disabled={checking} onClick={() => void capture()}>
        {checking ? 'Checking…' : 'Check again'}
      </button>
      {checked && !checking && <p>{error || 'No change yet.'}</p>}
    </>
  )
  const contact = (
    <a className="back" href={CONTACT}>
      contact me on voxel.shop
    </a>
  )

  return (
    <main className="thanks">
      <DevBadge />
      <section className="b" aria-live="polite">
        {error && !result ? (
          <>
            <h1>We could not confirm your payment</h1>
            <p>{error}</p>
            {canRetry && (
              <button type="button" className="go" disabled={checking} onClick={() => void capture()}>
                {checking ? 'Checking…' : 'Try again'}
              </button>
            )}
            <p>If you were charged, {contact}.</p>
          </>
        ) : !result ? (
          <h1>Confirming your coffee…</h1>
        ) : result.status === 'paid' ? (
          <>
            <h1>Thank you!</h1>
            <p>Your coffee arrived. {result.emailed && 'Check your email too.'}</p>
            {result.coupon && (
              <>
                <p>
                  {result.percent}% off {result.plugin} on voxel.shop, single use:
                </p>
                <code>{result.coupon}</code>
                <p>
                  Keep this code, then use it on <a className="back" href={CONTACT}>voxel.shop</a>.
                </p>
              </>
            )}
            {result.percent > 0 && !result.coupon && (
              <>
                <p>Your coupon is delayed. I have been notified.</p>
                {recheck}
              </>
            )}
          </>
        ) : result.status === 'pending' ? (
          <>
            <h1>Almost there</h1>
            <p>PayPal is still reviewing your payment. Keep this link and check again later.</p>
            {recheck}
          </>
        ) : (
          <>
            <h1>Payment not completed</h1>
            <p>PayPal did not confirm the payment. If you were charged, {contact}.</p>
          </>
        )}
        <a className="back" href="/">
          Back to home
        </a>
      </section>
    </main>
  )
}
