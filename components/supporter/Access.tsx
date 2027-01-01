import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { SUPER_PLUGINS, type Plugin } from '../../shared/plugins'
import type { Act, SignedIn } from './types'

function Card({ plugin, state, busy, act }: { plugin: Plugin; state: SignedIn; busy: string; act: Act }) {
  const { voxelUsername } = state.account
  const unlocked = state.unlocked.includes(plugin.resourceId)
  const owned = !unlocked && state.owned.includes(plugin.resourceId)
  const pending = state.pending.includes(plugin.resourceId)
  const blocked = unlocked || owned ? '' : !voxelUsername ? 'Link your voxel.shop account in Account.' : !state.available && !pending ? 'No access available.' : ''
  const why = `why-${plugin.resourceId}`

  return (
    <li className="plugin">
      <img src={plugin.icon} width={64} height={64} alt="" />
      <h3>{plugin.name}</h3>
      <p>{plugin.tagline}</p>
      {unlocked || owned ? (
        <a className="ok" href={`https://voxel.shop/resource/${plugin.resourceId}`}>
          {owned ? 'Already yours' : 'Unlocked'}<span className="sr"> — open {plugin.name} on voxel.shop</span>
        </a>
      ) : (
        <DialogTrigger>
          <Button className="go" aria-label={`Unlock ${plugin.name}`} aria-describedby={blocked ? why : undefined} isDisabled={Boolean(blocked) || Boolean(busy)}>
            {busy === 'unlock' ? 'Unlocking…' : 'Unlock'}
          </Button>
          <ModalOverlay className="overlay" isDismissable>
            <Modal className="sheet">
              <Dialog role="alertdialog" aria-describedby={`effect-${plugin.resourceId}`}>
                {({ close }) => (
                  <>
                    <Heading slot="title">Unlock {plugin.name}?</Heading>
                    <p id={`effect-${plugin.resourceId}`}>
                      {pending ? (
                        'Your access is already set aside. It will be added to the voxel.shop account you started with.'
                      ) : (
                        <>
                          It will be added to the voxel.shop account <b>{voxelUsername}</b>. This uses one access and cannot be undone.
                        </>
                      )}
                    </p>
                    <div className="choices">
                      <Button className="x" autoFocus onPress={close}>
                        Not now
                      </Button>
                      <Button
                        className="x"
                        onPress={() => {
                          close()
                          act('unlock', { resourceId: plugin.resourceId })
                        }}
                      >
                        Unlock
                      </Button>
                    </div>
                  </>
                )}
              </Dialog>
            </Modal>
          </ModalOverlay>
        </DialogTrigger>
      )}
      {blocked && <small id={why}>{blocked}</small>}
      {pending && !blocked && <small>The last unlock did not finish. Your access is set aside for it.</small>}
    </li>
  )
}

export function Access({ state, busy, act }: { state: SignedIn; busy: string; act: Act }) {
  const n = state.available

  return (
    <section className="block">
      <h2>
        {n} {n === 1 ? 'access' : 'accesses'} available
      </h2>
      <p>You get one for every month you pay. Unused ones are kept, also for plugins published later.</p>
      <ul className="plugins">
        {SUPER_PLUGINS.map((plugin) => (
          <Card key={plugin.resourceId} plugin={plugin} state={state} busy={busy} act={act} />
        ))}
      </ul>
    </section>
  )
}
