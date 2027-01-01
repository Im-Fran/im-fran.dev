import { Button } from 'react-aria-components'
import { PRICE_LABEL } from '../../shared/supporter'
import { CancelDialog } from './CancelDialog'
import { BENEFITS, day, type Act, type SignedIn } from './types'

type Props = { state: SignedIn; busy: string; act: Act; waiting: boolean; processing: boolean; onCheck: () => void }

export function Subscription({ state, busy, act, waiting, processing, onCheck }: Props) {
  const { status, until } = state
  const offer = (status === 'none' && !waiting) || status === 'suspended'

  return (
    <>
      <section className="block">
        <h2>{PRICE_LABEL}</h2>
        <p>
          {status === 'active' && until && `Renews on ${day(until)}.`}
          {status === 'gift' && until && `Your Supporter plan runs until ${day(until)}. Nothing is charged.`}
          {status === 'cancelled' && until && `Cancelled. You keep access until ${day(until)}.`}
          {status === 'suspended' && 'Your last payment failed, so the role was removed. Subscribe again to get it back.'}
          {status === 'none' && !waiting && 'You have no active subscription. What you unlocked is still yours.'}
          {(waiting || status === 'pending') && (processing || busy === 'load' ? 'Confirming your subscription…' : 'No payment confirmation from PayPal yet.')}
        </p>
        <ul className="benefits">
          {BENEFITS.map((benefit) => (
            <li key={benefit}>{benefit}</li>
          ))}
        </ul>
        <div className="row">
          {offer && (
            <Button className="go" isPending={busy === 'subscribe'} onPress={() => act('subscribe')}>
              {busy === 'subscribe' ? 'Opening PayPal…' : 'Subscribe again'}
            </Button>
          )}
          {(waiting || status === 'pending') && !processing && (
            <Button className="x" isPending={busy === 'load'} onPress={onCheck}>
              {busy === 'load' ? 'Checking…' : 'Check again'}
            </Button>
          )}
          {(status === 'active' || status === 'pending') && <CancelDialog until={until} busy={busy} onConfirm={() => act('cancel')} />}
        </div>
      </section>
    </>
  )
}
