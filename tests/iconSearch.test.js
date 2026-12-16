import assert from 'node:assert/strict'
import { test } from 'node:test'
import { iconUrl, searchIcons, suggestIcons } from '../src/lib/iconSearch.js'

const index = {
  icons: [
    ['amazon', '', 'e-commerce'],
    ['amazon-prime', 'prime-video amazon-video', 'video-streaming'],
    ['amazon-web-services'],
    ['apple'],
    ['apple-music', '', 'music-streaming'],
    ['netflix'],
    ['netto'],
    ['video'],
    ['spotify', '', 'media'],
  ],
}
const names = (hits) => hits.map((h) => h.name)

test('search puts exact names and other names first', () => {
  assert.deepEqual(names(searchIcons(index, 'Amazon')), ['amazon', 'amazon-prime', 'amazon-web-services'])
  assert.deepEqual(names(searchIcons(index, 'prime video')).slice(0, 1), ['amazon-prime'])
  assert.deepEqual(names(searchIcons(index, 'music')), ['apple-music'])
  assert.deepEqual(searchIcons(index, '   '), [])
})

test('suggestions come from the words of the payment name', () => {
  assert.deepEqual(names(suggestIcons(index, 'NETFLIX.COM')), ['netflix'])
  assert.equal(names(suggestIcons(index, 'Prime Video'))[0], 'amazon-prime')
  assert.deepEqual(names(suggestIcons(index, 'Netto 1234 København')), ['netto'])
  assert.deepEqual(suggestIcons(index, 'MobilePay A. Jensen'), [])
})

test('icons load from the Dashboard Icons CDN', () => {
  assert.equal(iconUrl('netflix'), 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/webp/netflix.webp')
})
