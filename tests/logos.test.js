import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { BRAND_CHOICES, brandLogo, methodLogos } from '../src/lib/logos.js'
import { paymentMethod } from '../server/map.js'

const files = (dir) => readdirSync(new URL(`../src/assets/${dir}/`, import.meta.url)).map((f) => f.replace(/\.svg$/, ''))

test('every payment method the bank text can give has a logo file', () => {
  const pay = files('pay')
  for (const text of ['DK-NOTA1 X', 'Visa/Dankort køb', 'Visa køb', 'Mastercard', 'Maestro', 'MobilePay', 'Apple Pay', 'Google Pay', 'Betalingsservice']) {
    const logos = methodLogos(paymentMethod(text))
    assert.ok(logos.length, text)
    for (const name of logos) assert.ok(pay.includes(name), `${name}.svg missing`)
  }
  assert.deepEqual(methodLogos('Visa/Dankort'), ['visa', 'dankort'])
  assert.deepEqual(methodLogos('Something else'), [])
})

test('known services get their logo, by payment name', () => {
  assert.equal(brandLogo('NETFLIX.COM 866-579-7172'), 'netflix')
  assert.equal(brandLogo('Spotify P2A3B4'), 'spotify')
  assert.equal(brandLogo('APPLE.COM/BILL'), 'apple')
  assert.equal(brandLogo('iCloud+ 50 GB'), 'apple')
  assert.equal(brandLogo('Disney Plus'), 'disney-plus')
  assert.equal(brandLogo('HBO Max'), 'hbo-max')
  // How a shop was paid is not a payment to Apple
  assert.equal(brandLogo('Apple Pay Netto'), undefined)
  assert.equal(brandLogo('Corner Supermarket'), undefined)
  const brands = files('brands')
  for (const name of ['netflix', 'spotify', 'youtube', 'disney-plus', 'hbo-max', 'viaplay', 'storytel', 'audible', 'apple']) assert.ok(brands.includes(name), name)
})

test('more services get their logo; Prime Video gets Amazon\'s', () => {
  assert.equal(brandLogo('Amazon Prime Video'), 'amazon')
  assert.equal(brandLogo('PRIMEVIDEO.COM'), 'amazon')
  assert.equal(brandLogo('AMZN Mktp DE'), 'amazon')
  assert.equal(brandLogo('Amazon Music'), 'amazon-music')
  assert.equal(brandLogo('Apple Music'), 'apple-music')
  assert.equal(brandLogo('DR TV'), 'drtv')
  assert.equal(brandLogo('Amazon Pay Zalando'), undefined)
  const brands = files('brands')
  for (const { logo } of BRAND_CHOICES) assert.ok(brands.includes(logo), `${logo}.svg missing`)
})
