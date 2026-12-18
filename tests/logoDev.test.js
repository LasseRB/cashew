import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guessSite, logoDevUrl, searchSite, SITE } from '../src/lib/logoDev.js'
import { cleanPicture, pictureFor, shopPayees } from '../src/lib/pictures.js'

const tiny = 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4TAYAAAAvAAAAAAfQ//73v/+BiOh/AAA='

test('a web address in the bank text is asked for as a domain', () => {
  assert.equal(guessSite('ZALANDO.DK 1234'), 'domain:zalando.dk')
  assert.equal(guessSite('www.Wolt.com Helsinki'), 'domain:wolt.com')
})

test('otherwise the first words of the name, without card and payment words or numbers', () => {
  assert.equal(guessSite('NETTO 1234 KBH'), 'name:netto kbh')
  assert.equal(guessSite('Visa/Dankort køb Føtex Aarhus C'), 'name:føtex aarhus')
  assert.equal(guessSite('Apple Pay IKEA'), 'name:ikea')
  assert.equal(guessSite('MobilePay 12345678'), null)
  assert.equal(guessSite('DK 1234'), null)
  assert.equal(guessSite(''), null)
})

test('what you type in the picture window: a web address or a name', () => {
  assert.equal(searchSite('https://www.Netto.dk/tilbud'), 'domain:netto.dk')
  assert.equal(searchSite('  Lidl   Danmark '), 'name:lidl danmark')
  assert.equal(searchSite('<script>'), null)
  assert.equal(searchSite(''), null)
})

test('the image address needs a key and a clean site', () => {
  assert.equal(logoDevUrl('name:netto', { key: '' }), undefined)
  assert.equal(logoDevUrl('name:../x', { key: 'pk_test' }), undefined)
  const url = new URL(logoDevUrl('name:føtex aarhus', { key: 'pk_test', size: 96 }))
  assert.equal(url.origin, 'https://img.logo.dev')
  assert.equal(decodeURIComponent(url.pathname), '/name/føtex aarhus')
  assert.equal(url.searchParams.get('token'), 'pk_test')
  assert.equal(url.searchParams.get('fallback'), '404')
  assert.equal(new URL(logoDevUrl('domain:netto.dk', { key: 'pk_test' })).pathname, '/netto.dk')
  assert.ok(SITE.test('name:h&m'))
})

test('a Logo.dev logo can be chosen, with or without its small picture', () => {
  assert.deepEqual(cleanPicture({ site: 'domain:netto.dk', image: tiny }), { site: 'domain:netto.dk', image: tiny })
  assert.deepEqual(cleanPicture({ site: 'name:netto' }), { site: 'name:netto' })
  assert.equal(cleanPicture({ site: 'https://evil.example' }), null)
  assert.equal(cleanPicture({ site: 'name:netto', image: 'https://evil.example/a.png' }), null)
})

test('a guess on Logo.dev comes only after your choice and the app\'s own logos, and only when asked', () => {
  const shops = new Set(['netto 1234'])
  assert.equal(pictureFor('Netto 1234'), null)
  assert.deepEqual(pictureFor('Netto 1234', {}, { lookup: true, shops }), { site: 'name:netto', chosen: false })
  assert.deepEqual(pictureFor('Netflix', {}, { lookup: true, shops }), { logo: 'netflix', chosen: false })
  assert.deepEqual(pictureFor('Netto 1234', { 'netto 1234': { letters: true } }, { lookup: true, shops }), { letters: true, chosen: true })
})

test('only shops are looked up: paid by card or Betalingsservice, or with a web address', () => {
  const shops = shopPayees([
    { name: 'Netto  1234', amount: -50, method: 'Dankort' },
    { name: 'Ørsted', amount: -400, method: 'Betalingsservice' },
    { name: 'MobilePay A. Jensen', amount: -150, method: 'MobilePay' },
    { name: 'Maria Hansen', amount: -100 },
    { name: 'Refund shop', amount: 80, method: 'Visa' },
  ])
  assert.deepEqual([...shops], ['netto 1234', 'ørsted'])
  assert.equal(pictureFor('Maria Hansen', {}, { lookup: true, shops }), null)
  assert.equal(pictureFor('MobilePay A. Jensen', {}, { lookup: true, shops }), null)
  assert.deepEqual(pictureFor('ZALANDO.DK', {}, { lookup: true, shops }), { site: 'domain:zalando.dk', chosen: false })
})
