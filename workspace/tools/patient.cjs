// Development only. For the press checks: a button that answers for the owner takes no press in the first moment it is
// there (browser/settles.ts), so a check waits it out as a person would. `force` presses at once.
const fs = require('node:fs'), path = require('node:path')
const ANSWERS = /const ANSWERS = '(.+)'/.exec(fs.readFileSync(path.join(__dirname, '../browser/settles.ts'), 'utf8'))[1], MOMENT = 700
module.exports = page => {
  const Locator = Object.getPrototypeOf(page.locator('x')), Keyboard = Object.getPrototypeOf(page.keyboard)
  if (Locator.patient) return
  Locator.patient = true
  const { click } = Locator, { press } = Keyboard
  Locator.click = async function (options) {
    if (!options?.force && await this.evaluate((b, s) => !!b.closest(s), ANSWERS)) {
      // It may be drawn again in the middle of it.
      await this.scrollIntoViewIfNeeded().catch(() => this.scrollIntoViewIfNeeded())
      await this.page().waitForTimeout(MOMENT)
    }
    return click.call(this, options)
  }
  Keyboard.press = async function (key, options) {
    const on = this._page ?? page
    if (key === 'Meta+Enter' || (['Enter', 'Space'].includes(key) && await on.evaluate(s => !!document.activeElement?.closest(s), ANSWERS).catch(() => false))) await on.waitForTimeout(MOMENT)
    return press.call(this, key, options)
  }
}
