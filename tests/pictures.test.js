import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanPicture, payeeKey, pictureFor } from '../src/lib/pictures.js'

const tiny = 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4TAYAAAAvAAAAAAfQ//73v/+BiOh/AAA='

test('a payee is the same however the bank spaces or capitalises it', () => {
  assert.equal(payeeKey('  Maria   HANSEN '), 'maria hansen')
})

test('your choice wins over the known logo', () => {
  assert.deepEqual(pictureFor('Netflix'), { logo: 'netflix', chosen: false })
  assert.deepEqual(pictureFor('Prime Video', { 'prime video': { logo: 'prime-video' } }), { logo: 'prime-video', chosen: true })
  assert.deepEqual(pictureFor('Maria Hansen', { 'maria hansen': { image: tiny } }), { image: tiny, chosen: true })
  assert.deepEqual(pictureFor('Netflix', { netflix: { letters: true } }), { letters: true, chosen: true })
  assert.equal(pictureFor('Corner shop'), null)
})

test('only the app\'s logos and small pictures can be used', () => {
  assert.equal(cleanPicture({ logo: 'nope' }), null)
  assert.equal(cleanPicture({ image: 'https://example.com/a.png' }), null)
  assert.equal(cleanPicture({ image: 'data:image/svg+xml;base64,PHN2Zz4=' }), null)
  assert.equal(cleanPicture({ image: `data:image/webp;base64,${'A'.repeat(8000)}` }), null)
  assert.deepEqual(cleanPicture({ image: tiny }), { image: tiny })
})

test('a logo from Dashboard Icons keeps its name and small picture', () => {
  assert.deepEqual(cleanPicture({ icon: 'amazon-prime', image: tiny }), { icon: 'amazon-prime', image: tiny })
  assert.deepEqual(pictureFor('Prime Video', { 'prime video': { icon: 'amazon-prime', image: tiny } }), { icon: 'amazon-prime', image: tiny, chosen: true })
  assert.equal(cleanPicture({ icon: '../evil', image: tiny }), null)
  assert.equal(cleanPicture({ icon: 'netflix' }), null)
})
