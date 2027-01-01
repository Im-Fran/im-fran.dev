import { PRICE_LABEL } from '../../shared/supporter'
import { SupporterEmblem } from '../SupporterEmblem'
import { day, type SignedIn } from './types'

export function Summary({ state }: { state: SignedIn }) {
  const { status, until, roleOk, available, unlocked } = state
  const subscribed = status === 'active' || status === 'cancelled' || status === 'gift'
  const ends = (status === 'cancelled' || status === 'gift') && until ? ` until ${day(until)}` : ''
  const perks = [
    ['Super plugins', `${unlocked.length} unlocked, ${available} ${available === 1 ? 'access' : 'accesses'} to use. Yours forever.`],
    ...(status === 'active' ? [['Next access', until ? `With your payment on ${day(until)}.` : 'With your next monthly payment.']] : []),
    ['Priority support', subscribed ? `Included${ends}.` : 'Not included without an active subscription.'],
    ['Discord role and private channels', !subscribed ? 'Not included without an active subscription.' : roleOk ? `Included${ends}.` : 'Included, but the role is delayed. See Account.'],
  ]

  return (
    <section className="block summary">
      <header className="crest">
        <SupporterEmblem />
      </header>
      <h2>
        {status === 'active' ? `Supporter · ${PRICE_LABEL}` : status === 'cancelled' ? 'Supporter · cancelled' : status === 'gift' ? 'Supporter' : status === 'pending' ? 'Confirming your subscription' : 'No active plan'}
      </h2>
      <dl>
        {perks.map(([name, detail]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
