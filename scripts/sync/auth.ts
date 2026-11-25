import type { Page } from 'playwright'
import { AuthExpiredError } from './types'

const AUTH_HOST_PATTERNS = [
  /login\.microsoftonline\.com/i,
  /sts\.leeds\.ac\.uk/i,
  /shibboleth/i,
  /adfs/i,
  /\/auth-saml\//i,
  /\/Panopto\/Pages\/Auth\/Login\.aspx/i,
]

export function isAuthRedirectUrl(url: string): boolean {
  return AUTH_HOST_PATTERNS.some((re) => re.test(url))
}

/**
 * Navigates to a Leeds SSO-protected page (Minerva or Panopto) and allows
 * silent Microsoft Entra ID SAML SSO redirects (`sso_reload=true`) to complete.
 *
 * Automatically clicks through benign single-account pickers ("Signed in") or
 * "Stay signed in?" prompts, and throws AuthExpiredError immediately if an
 * interactive email, password, or MFA prompt appears.
 */
export async function navigateWithSilentSso(
  page: Page,
  targetUrl: string,
  serviceName: string,
  log: (msg: string) => void,
  timeoutMs = 25_000,
): Promise<void> {
  const targetHost = new URL(targetUrl).host.toLowerCase()

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 })

  const deadline = Date.now() + timeoutMs
  let clickedAccountTile = false
  let clickedKmsi = false
  let clickedPanoptoSso = false
  let loggedSsoWait = false
  let loginPromptStreak = 0

  while (Date.now() < deadline) {
    const currentUrl = page.url()
    let currentHost = ''
    try {
      currentHost = new URL(currentUrl).host.toLowerCase()
    } catch {
      // ignore transient about:blank
    }

    // Success: landed on target host and not on a login/auth path
    if (currentHost === targetHost && !isAuthRedirectUrl(currentUrl)) {
      // Give SPA / Ultra shell a moment to settle
      await page.waitForTimeout(1500)
      const settledUrl = page.url()
      if (!isAuthRedirectUrl(settledUrl)) {
        return
      }
    }

    if (!loggedSsoWait && isAuthRedirectUrl(currentUrl)) {
      loggedSsoWait = true
      log(`${serviceName}: waiting for silent Leeds SSO redirect to complete…`)
    }

    // Handle Panopto's "Sign in using Minerva / Leeds" button if shown
    if (
      !clickedPanoptoSso &&
      /\/Panopto\/Pages\/Auth\/Login\.aspx/i.test(currentUrl)
    ) {
      const ssoBtn = page
        .locator(
          '#PageContentPlaceholder_loginControl_externalLoginButton, a:has-text("Sign in"), button:has-text("Sign in")',
        )
        .first()
      if (await ssoBtn.isVisible().catch(() => false)) {
        clickedPanoptoSso = true
        log('Panopto: clicking Leeds SSO sign-in button…')
        await ssoBtn.click().catch(() => undefined)
        await page.waitForTimeout(1500)
        continue
      }
    }

    // Handle Microsoft Entra ID intermediate pages
    if (/login\.microsoftonline\.com/i.test(currentUrl)) {
      // 1. Auto-confirm "Stay signed in?" if shown
      if (!clickedKmsi) {
        const kmsiBtn = page.locator('#KmsiCheckboxField, #idBtn_Back').first()
        const submitBtn = page.locator('#idSIButton9').first()
        if (
          (await kmsiBtn.isVisible().catch(() => false)) &&
          (await submitBtn.isVisible().catch(() => false))
        ) {
          clickedKmsi = true
          loginPromptStreak = 0
          log('Microsoft SSO: confirming "Stay signed in?"…')
          await submitBtn.click().catch(() => undefined)
          await page.waitForTimeout(1500)
          continue
        }
      }

      // 2. Auto-select the already signed-in Leeds account on "Pick an account"
      if (!clickedAccountTile) {
        const leedsTile = page
          .locator(
            'div.table[role="button"][data-test-id*="leeds.ac.uk"], div[data-test-id*="leeds.ac.uk"]',
          )
          .first()
        if (await leedsTile.isVisible().catch(() => false)) {
          clickedAccountTile = true
          loginPromptStreak = 0
          log('Microsoft SSO: selecting cached University of Leeds account…')
          await leedsTile.click().catch(() => undefined)
          await page.waitForTimeout(1500)
          continue
        }
      }

      // 3. Detect interactive MFA challenge
      const mfaVisible = await page
        .locator(
          '#idDiv_SAOTCS_Title, #idRichContext_DisplaySign, #idTxtBx_SAOTCC_OTC',
        )
        .first()
        .isVisible()
        .catch(() => false)
      if (mfaVisible) {
        throw new AuthExpiredError(
          `${serviceName} requires Leeds MFA verification. Run "npm run sync:login" to re-authenticate.`,
        )
      }

      // 4. Detect settled password or email prompt (wait 4 ticks / ~2.5s so transient SAML redirects aren't misread)
      const passwordVisible = await page
        .locator('input[type="password"]:visible')
        .first()
        .isVisible()
        .catch(() => false)
      const emailVisible = await page
        .locator('input[name="loginfmt"]:visible')
        .first()
        .isVisible()
        .catch(() => false)

      if (passwordVisible || emailVisible) {
        loginPromptStreak++
        if (loginPromptStreak >= 4) {
          throw new AuthExpiredError(
            `${serviceName} session expired (Microsoft login prompt shown). Run "npm run sync:login" to re-authenticate.`,
          )
        }
      } else {
        loginPromptStreak = 0
      }
    }

    await page.waitForTimeout(650)
  }

  throw new AuthExpiredError(
    `${serviceName} did not finish Leeds SSO within ${Math.round(timeoutMs / 1000)}s (last URL: ${page.url()}). Run "npm run sync:login" or try "npm run sync -- --headed" to inspect.`,
  )
}
