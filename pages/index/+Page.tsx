import avatar from '../../assets/images/avatar.png'
import { Coffee, Discord, GitHub, Hexagon, SimpleCoreAPI, SpigotMC, Voxel } from '../../components/icons'
import { CoffeeDialog } from '../../components/CoffeeDialog'
import { DevBadge } from '../../components/DevBadge'
import { SupporterEmblem } from '../../components/SupporterEmblem'
import { Wall } from '../../components/Wall'
import { PRICE_LABEL } from '../../shared/supporter'
import '../style.css'

export default function Page() {
  return (
    <main>
      <DevBadge />
      <div className="g">
        <section className="b hero">
          <Hexagon className="w" stroke="#35d0ba" width={30} />
          <Hexagon className="w w2" stroke="#f2a93b" width={30} />
          <div className="hw">
            <Hexagon fill="#0f232d" stroke="#35d0ba" width={22} />
            <img className="av" src={avatar} width={614} height={640} alt="Avatar of Im-Fran" />
          </div>
          <div>
            <h1>
              Im<span>-Fran</span>
            </h1>
            <div className="sig">
              made with coffee{' '}
              <span style={{ color: '#f2a93b' }}>
                <Coffee />
              </span>{' '}
              by <b>Im-Fran</b>
            </div>
          </div>
        </section>

        <a className="b sp" href="https://www.spigotmc.org/members/353854/" target="_blank" rel="noopener">
          <i>
            <SpigotMC />
          </i>
          <span>
            <b>SpigotMC</b>
            <small>My resources</small>
          </span>
        </a>

        <a className="b vx" href="https://voxel.shop/user/6851" target="_blank" rel="noopener">
          <i>
            <Voxel />
          </i>
          <span>
            <b>voxel.shop</b>
            <small>My products</small>
          </span>
        </a>

        <a className="b api" href="https://github.com/Im-Fran/SimpleCoreAPI" target="_blank" rel="noopener">
          <SimpleCoreAPI />
          <span>
            <b>SimpleCoreAPI</b>
            <small>Kotlin library for plugins, on GitHub</small>
          </span>
          <em>
            <GitHub />
          </em>
        </a>

        <CoffeeDialog />

        <a className="b api" href="/discord" target="_blank" rel="noopener">
          <Discord />
          <span>
            <b>Discord</b>
            <small>Join the server</small>
          </span>
        </a>

        <a className="b api" href="/supporter">
          <SupporterEmblem className="mini" />
          <span>
            <b>Become a Supporter</b>
            <small>Discord role and private channels, {PRICE_LABEL}</small>
          </span>
        </a>
      </div>
      <Wall />
      <footer className="foot">
        <a href="/terms">Terms of Service</a> · <a href="/privacy">Privacy Policy</a>
      </footer>
    </main>
  )
}
