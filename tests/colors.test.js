import test from 'node:test'
import assert from 'node:assert/strict'
import { colorName, colorVar, hexToHsv, hsvToHex, isHex } from '../src/lib/colors.js'

test('saved colours turn into CSS colours, and nothing else does', () => {
  assert.equal(colorVar('blue'), 'var(--c-blue)')
  assert.equal(colorVar('#12ab9f'), '#12ab9f')
  assert.equal(colorVar(null), null)
  assert.equal(colorVar('url(x)'), null)
  assert.equal(colorVar('#12ab9'), null)
  assert.equal(isHex('#ABCDEF'), true)
  assert.equal(colorName('#12ab9f'), '#12AB9F')
  assert.equal(colorName('teal'), 'Teal')
  assert.equal(colorName(null), 'No colour')
})

test('colour wheel values convert to hex and back', () => {
  assert.equal(hsvToHex(0, 1, 1), '#ff0000')
  assert.equal(hsvToHex(120, 1, 1), '#00ff00')
  assert.equal(hsvToHex(240, 1, 0.5), '#000080')
  assert.equal(hsvToHex(0, 0, 1), '#ffffff')
  for (const hex of ['#3b82f6', '#12ab9f', '#7c2d12', '#000000', '#ffffff']) {
    const { h, s, v } = hexToHsv(hex)
    assert.equal(hsvToHex(h, s, v), hex)
  }
})
