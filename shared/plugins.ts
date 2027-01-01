export type Plugin = { resourceId: number; name: string; tagline: string; icon: string }

const plugin = (resourceId: number, name: string, tagline: string): Plugin => ({
  resourceId,
  name,
  tagline,
  icon: `https://r2-product-icon.voxel.shop/default/${resourceId}?t=1`,
})

// Premium plugins from https://voxel.shop/user/6851.
// resourceId is the number in the plugin's voxel.shop link.
export const PLUGINS: Plugin[] = [
  plugin(1478, 'SuperAuth', 'Secure your users and server!'),
  plugin(1645, 'SuperManager', 'Fully customize your server.'),
]

/** The ones a Supporter's accesses can unlock. */
export const SUPER_PLUGINS = PLUGINS.filter((p) => p.name.startsWith('Super'))
