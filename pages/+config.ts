import type { Config } from 'vike/types'
import vikeReact from 'vike-react/config'

export default {
  extends: [vikeReact],
  prerender: true,
  lang: 'en',
  title: 'Im-Fran',
  description:
    'Personal landing page for Im-Fran, a Minecraft plugin developer, with links to SpigotMC, voxel.shop, SimpleCoreAPI and PayPal.',
} satisfies Config
