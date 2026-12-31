import { Button, FieldError, Label, ListBox, ListBoxItem, Popover, Select, SelectValue } from 'react-aria-components'
import { PLUGINS, type Plugin } from '../shared/plugins'
import { Hexagon } from './icons'

// The capitals of the name, inside the site's hexagon: SuperAuth -> SA.
function Badge({ name }: { name: string }) {
  return (
    <span className="badge" aria-hidden="true">
      <Hexagon fill="#0f232d" stroke="currentColor" width={36} />
      <span>{name.replace(/[^A-Z?]/g, '').slice(0, 2)}</span>
    </span>
  )
}

function Row({ plugin, percent }: { plugin: Plugin; percent: number }) {
  return (
    <span className="plugin-row">
      <Badge name={plugin.name} />
      <span>
        <b>{plugin.name}</b>
        <small>{percent}% off with this coffee</small>
      </span>
    </span>
  )
}

type Props = { value: number | null; onChange: (resourceId: number | null) => void; percent: number }

export function PluginSelect({ value, onChange, percent }: Props) {
  const selected = PLUGINS.find((p) => p.resourceId === value)

  return (
    <Select className="field plugins" isRequired value={value} onChange={(v) => onChange(v as number | null)}>
      <Label>Plugin for your coupon</Label>
      <Button className="select">
        <SelectValue>
          {selected ? (
            <Row plugin={selected} percent={percent} />
          ) : (
            <span className="plugin-row">
              <Badge name="?" />
              <span>Choose a plugin</span>
            </span>
          )}
        </SelectValue>
        <svg className="chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </Button>
      <FieldError className="err">Choose the plugin for your coupon.</FieldError>
      <Popover className="menu">
        <ListBox>
          {PLUGINS.map((p) => (
            <ListBoxItem key={p.resourceId} id={p.resourceId} textValue={p.name} className="option">
              <Row plugin={p} percent={percent} />
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  )
}
