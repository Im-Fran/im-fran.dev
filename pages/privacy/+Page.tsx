import { CONTACT, LegalPage } from '../../components/LegalPage'
import '../style.css'

export default function Page() {
  return (
    <LegalPage title="Privacy Policy">
      <p>
        This policy explains what data is handled by the Minecraft plugins published by Im-Fran and by this
        website. They are different, so they are described separately.
      </p>

      <h2>1. Plugins</h2>
      <p>
        The plugins do not collect data that identifies you. Any data they do collect is statistical. Data that a
        plugin stores on your own server, such as player records, stays under the control of whoever runs that
        server, who is responsible for it. Marketplaces and GitHub handle your purchases, downloads and issues
        under their own policies.
      </p>

      <h2>2. What this website stores when you buy a coffee</h2>
      <ul>
        <li>The email address of your PayPal account.</li>
        <li>The amount, the PayPal order ID, the payment status and the dates.</li>
        <li>The plugin you chose and your coupon code, if the amount includes one.</li>
        <li>The name and message you type, both optional.</li>
      </ul>
      <p>
        Your name, message and amount are shown publicly on the coffee wall, and the amount counts towards the
        total shown there. Your email is not shown. Card and
        bank details are entered on PayPal and never reach this site.
      </p>

      <h2>3. What this website stores when you subscribe</h2>
      <ul>
        <li>Your Discord account ID.</li>
        <li>The PayPal subscription ID, its status, and the date of each payment.</li>
        <li>The email address of your PayPal account, which you can change to another contact address.</li>
        <li>The name you choose for this site.</li>
        <li>Your voxel.shop username and user ID, and the plugins you unlocked.</li>
        <li>If your subscription is a gift or paid outside PayPal: your Discord ID, its dates, a short note and, if given, your email.</li>
      </ul>
      <p>
        Signing in with Discord shares your account ID and name, and lets the site add you to my server. Your Discord
        email is not requested. Nothing about subscribers is shown to others on this site; the welcome message and the
        role are visible on the Discord server.
      </p>

      <h2>4. What it is used for</h2>
      <p>
        To confirm the payment, create your coupon, send the thank-you email, show your message and solve problems
        with your order, to give or remove the Supporter role, to email you about each access to a plugin and to add the
        plugins you unlock to your voxel.shop account. Your data is not sold or used for advertising.
      </p>

      <h2>5. Services involved</h2>
      <ul>
        <li>PayPal processes the payment.</li>
        <li>Discord signs you in, holds the role and shows the welcome message.</li>
        <li>Cloudflare hosts the site and database, sends the email, keeps server logs and may collect visit statistics.</li>
        <li>
          voxel.shop creates the coupon, receiving the code, discount and plugin. For Supporters it also receives your
          voxel.shop username or user ID to find your account and add the plugins you unlock, and it serves the plugin
          icons.
        </li>
        <li>Google Fonts serves the fonts, so Google receives your IP address when a page loads.</li>
      </ul>
      <p>These providers may process data outside your country, under their own privacy policies.</p>

      <h2>6. Cookies</h2>
      <p>
        This site sets no cookies for advertising or tracking. If you sign in with Discord, it sets a session cookie
        with your account ID and name for 30 days, and a short-lived one during sign-in. Cloudflare and PayPal may use
        cookies needed for security and payments.
      </p>

      <h2>7. How long it is kept, and your choices</h2>
      <p>
        Coffee and subscription records are not deleted automatically. You can ask to see, correct or delete your data, or to
        remove your message from the wall, by <a href={CONTACT}>contacting me on voxel.shop</a>. Some records may
        need to be kept where the law requires it. Please do not send personal data in a public GitHub issue.
      </p>

      <h2>8. Changes</h2>
      <p>This policy may change; the date above shows the latest version.</p>
    </LegalPage>
  )
}
