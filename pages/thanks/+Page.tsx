import { useCallback, useEffect, useRef, useState } from 'react'
import { DevBadge } from '../../components/DevBadge'
import '../style.css'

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
  const started = useRef(false)

  const capture = useCallback(async () => {
    setError('')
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
    }
  }, [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    void capture()
  }, [capture])

  return (
    <main className="thanks">
      <DevBadge />
      <section className="b" aria-live="polite">
        {error ? (
          <>
            <h1>Hmm.</h1>
            <p>{error}</p>
            {canRetry && (
              <button type="button" className="go" onClick={() => void capture()}>
                Try again
              </button>
            )}
          </>
        ) : !result ? (
          <p>Confirming your coffee…</p>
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
              </>
            )}
            {result.percent > 0 && !result.coupon && (
              <p>Your coupon is delayed. I have been notified; reload this page later to check.</p>
            )}
          </>
        ) : result.status === 'pending' ? (
          <>
            <h1>Almost there</h1>
            <p>PayPal is still reviewing your payment. Keep this link and reload it later.</p>
          </>
        ) : (
          <>
            <h1>Payment not completed</h1>
            <p>PayPal did not confirm the payment. If you were charged, please contact me.</p>
          </>
        )}
        <a className="back" href="/">
          Back to home
        </a>
      </section>
    </main>
  )
}
