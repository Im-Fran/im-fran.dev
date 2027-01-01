import { CONTACT, LegalPage } from '../../components/LegalPage'
import '../style.css'

export default function Page() {
  return (
    <LegalPage title="Terms of Service">
      <p>
        These terms cover the Minecraft plugins published by Im-Fran and this website. By buying, downloading or
        using a plugin, or by buying a coffee or a subscription here, you accept them. If you do not agree, do not use them.
      </p>

      <h2>1. Plugins and where they are sold</h2>
      <p>
        Plugins are offered through marketplaces such as voxel.shop and SpigotMC, or as source code on GitHub.
        Payments for plugins are handled by the marketplace, whose own terms also apply.
      </p>

      <h2>2. Open-source licenses</h2>
      <p>
        Some projects, including SuperAuth and SimpleCoreAPI, publish their source code under the GNU General
        Public License v3.0. That license governs how you may use, copy, modify and share that code. Nothing in
        these terms takes away a right the license gives you.
      </p>

      <h2>3. No refunds</h2>
      <p>
        All plugin sales are final and no refunds are given. Before buying, check the description, the supported
        server software and Minecraft versions, and the requirements on the product page.
      </p>

      <h2>4. Provided as is</h2>
      <p>
        The software is provided “as is” and “as available”, without warranty of any kind, express or implied,
        including merchantability, fitness for a particular purpose and non-infringement. There is no guarantee
        that it is free of errors, secure, compatible with your server or other plugins, or that it will keep
        working with future versions of Minecraft or server software. Updates and new features are not
        guaranteed.
      </p>

      <h2>5. Your responsibilities</h2>
      <ul>
        <li>Keep backups of your server, worlds and databases, and test updates before using them in production.</li>
        <li>Configure the plugins securely and keep your server software up to date.</li>
        <li>Follow the law and the Minecraft End User License Agreement.</li>
      </ul>

      <h2>6. Limitation of liability</h2>
      <p>
        To the extent the law allows, the author is not liable for direct or indirect damage or loss, including
        lost data, lost revenue or server downtime, arising from the use of, or inability to use, the software or
        this website. You use them at your own risk.
      </p>

      <h2>7. Support</h2>
      <p>
        Support is given through GitHub issues. Open an issue in the repository of the plugin you need help with:
      </p>
      <ul>
        <li>
          <a href="https://github.com/Im-Fran/SuperAuth/issues">SuperAuth issues</a>
        </li>
        <li>
          <a href="https://github.com/Im-Fran/SimpleCoreAPI/issues">SimpleCoreAPI issues</a>
        </li>
      </ul>
      <p>If a plugin has no public repository, you can contact me on Discord (coming soon).</p>
      <p>
        Subscribed Supporters get priority support in the Supporter channels of my Discord server, with no guaranteed
        response time.
      </p>
      <p>
        Include the plugin version, server software and Minecraft version, the steps to reproduce the problem and
        the relevant logs. Issues are public: remove passwords, keys, IP addresses and personal data first. Do not
        report security vulnerabilities in a public issue; use the repository’s private vulnerability reporting if
        it is available, or <a href={CONTACT}>contact me on voxel.shop</a>. Support is offered on a best-effort
        basis, with no guaranteed response time.
      </p>

      <h2>8. Coffees and coupons</h2>
      <ul>
        <li>A coffee is a voluntary tip of US$3 to US$500, paid through PayPal. It is not refundable.</li>
        <li>From US$5 it includes a 40% discount coupon, and from US$20 an 80% one, for one plugin you choose.</li>
        <li>
          A coupon works once, has no cash value and cannot be exchanged for another plugin. voxel.shop does not
          lower a price below US$0.75.
        </li>
        <li>
          Names, messages and amounts on the coffee wall are public. Do not post anything unlawful, abusive or that
          belongs to someone else. Messages may be hidden at any time.
        </li>
      </ul>

      <h2>9. Supporter subscription</h2>
      <ul>
        <li>
          US$8.99 per month, paid through PayPal. It renews automatically every month until you cancel.
        </li>
        <li>
          It gives your Discord account the Supporter role and its private channels on my Discord server, with priority
          support while subscribed. What those channels hold may change, and Discord’s own terms also apply.
        </li>
        <li>
          Each monthly payment gives you one access to unlock a plugin whose name starts with “Super”, on your voxel.shop
          account. An unlocked plugin is yours for good, also after you cancel. Unused accesses are kept when you cancel,
          including for plugins published later. An access has no cash value, and unlocking cannot be undone.
        </li>
        <li>
          Cancel at any time on the <a href="/supporter">Supporter page</a> or in PayPal. You keep the role until the
          end of the period already paid.
        </li>
        <li>
          Payments are not refunded, except where the law requires it. A refund or chargeback removes the role, priority
          support and that payment’s access if it was not used. Plugins already unlocked stay yours.
        </li>
        <li>The role can be removed, and the subscription cancelled, for breaking the server’s rules.</li>
      </ul>

      <h2>10. Changes and your legal rights</h2>
      <p>
        These terms may change; the date above shows the latest version, which applies from then on. Nothing here
        limits rights that consumer protection or other laws do not allow to be limited.
      </p>

      <h2>11. Contact</h2>
      <p>
        For questions about these terms, <a href={CONTACT}>contact me on voxel.shop</a>.
      </p>
    </LegalPage>
  )
}
