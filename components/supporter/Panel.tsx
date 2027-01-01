import { useEffect, useState, type ReactNode } from 'react'
import { Tab, TabList, TabPanel, Tabs } from 'react-aria-components'
import { Access } from './Access'
import { Account } from './Account'
import { Subscription } from './Subscription'
import { Summary } from './Summary'
import type { Act, SignedIn } from './types'

const TABS = [
  ['summary', 'Summary'],
  ['account', 'Account'],
  ['subscription', 'Subscription'],
  ['access', 'Access'],
] as const

// Only rendered in the browser, once the state is in, so `window` is there.
const WIDE = '(min-width: 700px)'

type Props = {
  state: SignedIn
  busy: string
  act: Act
  waiting: boolean
  processing: boolean
  onCheck: () => void
  /** Where the latest notice or error came from, so a form can show its own next to its button. */
  from: string
  status: ReactNode
}

export function Panel({ state, busy, act, waiting, processing, onCheck, from, status }: Props) {
  const here = (name: string) => (
    <div className="status" aria-live="polite">
      {from === name && status}
    </div>
  )
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches)
  const [tab, setTab] = useState(() => {
    const hash = location.hash.slice(1)
    // Signing in drops the #: with something to unlock, that is most likely why they came.
    if (TABS.some(([id]) => id === hash)) return hash
    // Back from PayPal, the confirmation is what they are waiting for.
    if (waiting || location.search.includes('subscription_id')) return 'subscription'
    return 'summary'
  })

  useEffect(() => {
    const query = matchMedia(WIDE)
    const change = () => setWide(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])

  return (
    <Tabs
      className="tabs"
      orientation={wide ? 'vertical' : 'horizontal'}
      selectedKey={tab}
      onSelectionChange={(key) => {
        setTab(String(key))
        history.replaceState(null, '', `${location.pathname}${location.search}#${key}`)
      }}
    >
      <TabList className="tablist" aria-label="Your subscription">
        {TABS.map(([id, label]) => (
          <Tab key={id} id={id} className="tab">
            {label}
          </Tab>
        ))}
      </TabList>
      <div className="panes">
        <div className="status" aria-live="polite">
          {from !== 'account' && from !== 'voxel' && status}
        </div>
        <TabPanel id="summary" className="pane">
          <Summary state={state} />
        </TabPanel>
        <TabPanel id="account" className="pane">
          <Account state={state} busy={busy} act={act} feedback={{ account: here('account'), voxel: here('voxel') }} />
        </TabPanel>
        <TabPanel id="subscription" className="pane">
          <Subscription state={state} busy={busy} act={act} waiting={waiting} processing={processing} onCheck={onCheck} />
        </TabPanel>
        <TabPanel id="access" className="pane">
          <Access state={state} busy={busy} act={act} />
        </TabPanel>
      </div>
    </Tabs>
  )
}
