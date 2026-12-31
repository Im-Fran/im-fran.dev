import { DevBadge } from '../../components/DevBadge'
import '../style.css'

const CONTACT = 'https://voxel.shop/user/6851'

export default function Page() {
  return (
    <main className="legal">
      <DevBadge />
      <h1>Terms &amp; Privacy</h1>
      <p>Last updated: December 30, 2026.</p>

      <h2>Plugin terms of service</h2>
      <p>These terms apply to the Minecraft plugins published by Im-Fran. By buying or using one, you accept them.</p>
      <ul>
        <li>
          <strong>No refunds.</strong> All plugin sales are final.
        </li>
        <li>
          <strong>Provided as is.</strong> The software comes without warranty of any kind, express or implied,
          including fitness for a particular purpose. You use it at your own risk.
        </li>
        <li>
          To the extent the law allows, the author is not liable for any damage or loss, including lost data or
          server downtime, arising from the use of the software.
        </li>
        <li>Nothing here limits rights that the law does not allow to be limited.</li>
      </ul>

      <h2>Plugin privacy policy</h2>
      <p>
        The plugins do not collect data that identifies you. Any data they do collect is statistical.
      </p>

      <h2>This website</h2>
      <p>Buying a coffee is different from using a plugin, because it needs some data to work:</p>
      <ul>
        <li>PayPal processes the payment. This site never sees your card or bank details.</li>
        <li>
          It stores your PayPal email address, the amount, the chosen plugin and coupon, and the name and message
          you type. Your name and message are public; your email and amount are not shown.
        </li>
        <li>Your email is used to send the thank-you message and coupon.</li>
        <li>
          It runs on Cloudflare, which may collect statistics about visits, and it loads fonts from Google, which
          receives your IP address.
        </li>
      </ul>

      <h2>Contact</h2>
      <p>
        To ask about these terms or your data, <a href={CONTACT}>contact me on voxel.shop</a>.
      </p>
      <p>
        <a href="/">Back to home</a>
      </p>
    </main>
  )
}
