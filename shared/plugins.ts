export type Plugin = { resourceId: number; name: string }

// Premium plugins from https://voxel.shop/user/6851.
// resourceId is the number in the plugin's voxel.shop link.
export const PLUGINS: Plugin[] = [
  { resourceId: 1478, name: 'SuperAuth' },
  { resourceId: 1645, name: 'SuperManager' },
]
