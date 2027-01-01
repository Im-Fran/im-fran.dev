import type { FormEvent, ReactNode } from 'react'
import { Button, FieldError, Form, Input, Label, Text, TextField } from 'react-aria-components'
import type { Act, SignedIn } from './types'

const submit = (act: Act, name: 'account' | 'voxel') => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault()
  act(name, Object.fromEntries(new FormData(e.currentTarget)))
}

type Props = { state: SignedIn; busy: string; act: Act; feedback: { account: ReactNode; voxel: ReactNode } }

export function Account({ state, busy, act, feedback }: Props) {
  const { account, status, roleOk, user } = state
  const supporter = status === 'active' || status === 'cancelled' || status === 'gift'

  return (
    <>
      <section className="block">
        <h2>Discord</h2>
        <p>
          Connected as <b>{user.name}</b>.{' '}
          {supporter ? (roleOk ? 'Your Supporter role is on your account.' : 'Your role is delayed. It is retried automatically; signing out and in again also adds you back to my server.') : 'You do not have the Supporter role right now.'}
        </p>
        <div className="row">
          {supporter && (
            <>
              <a className="go" href="/discord">
                Open Discord
              </a>
              <Button className="x" isPending={busy === 'recheck'} isDisabled={Boolean(busy) && busy !== 'recheck'} onPress={() => act('recheck')}>
                {busy === 'recheck' ? 'Checking…' : 'Re-Check Status'}
              </Button>
            </>
          )}
          <Button className="x" isPending={busy === 'logout'} isDisabled={Boolean(busy) && busy !== 'logout'} onPress={() => act('logout')}>
            Sign out
          </Button>
        </div>
      </section>

      <section className="block">
        <h2>Your details</h2>
        <Form onSubmit={submit(act, 'account')}>
          <TextField className="field" name="displayName" defaultValue={account.displayName} isRequired maxLength={40}>
            <Label>Name on this site</Label>
            <Input />
            <FieldError className="err" />
          </TextField>
          <TextField className="field" name="email" type="email" defaultValue={account.email} isRequired maxLength={254}>
            <Label>Contact email</Label>
            <Input />
            <FieldError className="err" />
          </TextField>
          <Button className="x" type="submit" isPending={busy === 'account'}>
            {busy === 'account' ? 'Saving…' : 'Save'}
          </Button>
          {feedback.account}
        </Form>
      </section>

      <section className="block">
        <h2>voxel.shop</h2>
        <p>{account.voxelUsername ? `Plugins are added to ${account.voxelUsername}.` : 'Link your account to unlock plugins.'}</p>
        <Form onSubmit={submit(act, 'voxel')}>
          <TextField className="field" name="username" defaultValue={account.voxelUsername ?? ''} isRequired maxLength={50}>
            <Label>voxel.shop username</Label>
            <Input />
            <Text slot="description">
              You can find it in your <a href="https://voxel.shop/account/settings">voxel.shop settings</a>.
            </Text>
            <FieldError className="err" />
          </TextField>
          <Button className="x" type="submit" isPending={busy === 'voxel'}>
            {busy === 'voxel' ? 'Linking…' : account.voxelUsername ? 'Change' : 'Link'}
          </Button>
          {feedback.voxel}
        </Form>
      </section>
    </>
  )
}
