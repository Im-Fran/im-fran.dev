import { useState } from 'react'
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { day } from './types'

export function CancelDialog({ until, busy, onConfirm }: { until: string | null; busy: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false)

  return (
    <DialogTrigger isOpen={asking} onOpenChange={setAsking}>
      <Button className="x" isPending={busy === 'cancel'} isDisabled={Boolean(busy) && busy !== 'cancel'}>
        {busy === 'cancel' ? 'Cancelling…' : 'Cancel subscription'}
      </Button>
      <ModalOverlay className="overlay" isDismissable>
        <Modal className="sheet">
          <Dialog role="alertdialog" aria-describedby="cancel-effect">
            <Heading slot="title">Cancel your subscription?</Heading>
            <p id="cancel-effect">{until ? `You keep the role until ${day(until)}. Your plugins stay yours.` : 'No payment has been confirmed, so you will not get the role.'}</p>
            <div className="choices">
              <Button className="x" autoFocus onPress={() => setAsking(false)}>
                Keep it
              </Button>
              <Button
                className="x danger"
                onPress={() => {
                  setAsking(false)
                  onConfirm()
                }}
              >
                Cancel subscription
              </Button>
            </div>
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  )
}
