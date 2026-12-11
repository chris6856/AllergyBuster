# YourHealthIQ website (yourhealthiq.health)

Separate from allergybusted.com. Plain HTML/CSS/JS, no build tools needed on the server.

- **Upload folder:** `YourHealthIQWeb/` (everything in it, including the hidden `.htaccess`).
- **Edit pages:** the body of each page is in `website-src/pages/*.html`; the header and footer come from `YourHealthIQWeb/index.html`. After editing, run `python scripts/build-website.py` to rebuild the pages. Edit `index.html` directly.
- **Forms:** Contact and Share an Idea post to the Worker's `/contact` endpoint, which emails them via SendGrid (see `worker/src/index.ts`).

## Hosting setup (Bluehost + Namecheap)

1. **Bluehost:** add `yourhealthiq.health` to your hosting account (Websites → Add site / Domains → Assign, as an add-on domain). Note its document root folder, e.g. `public_html/yourhealthiq.health`.
2. **Namecheap:** Domain List → yourhealthiq.health → Manage → Nameservers → Custom DNS → `ns1.bluehost.com` and `ns2.bluehost.com`. (Alternative: keep Namecheap DNS and add an A record for `@` and a CNAME for `www` pointing to your Bluehost server; Bluehost shows the IP.) DNS changes can take a few hours.
3. **SSL:** in Bluehost, enable the free SSL certificate for the domain once DNS points to Bluehost. The `.htaccess` sends everyone to `https://yourhealthiq.health`.
4. **Upload:** File Manager (or FTP) into the domain's document root: all files and the `assets/` folder from `YourHealthIQWeb/`. Show hidden files so `.htaccess` is uploaded.
5. **Search engines:** add the site in Google Search Console and submit `https://yourhealthiq.health/sitemap.xml`. If Google reports 403 errors, lower Bluehost's bot protection for this domain (the same issue seen on allergybusted.com).

## Before the app launches

- Swap the "Coming soon" buttons for real App Store / Google Play links (`index.html`, two places).
- In App Store Connect and Play Console, set the privacy policy URL to `https://yourhealthiq.health/privacy.html` and the support URL to `https://yourhealthiq.health/contact.html`.
- In the app (`src/constants/purchases.ts`), point `PRIVACY_URL` / `TERMS_URL` at this site.
- Worker contact email still says "[AllergyBuster]" and goes to info@allergybusted.com; update when a yourhealthiq.health mailbox exists.
