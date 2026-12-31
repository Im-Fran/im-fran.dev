import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coffeeSize, couponPercent, formatUsd, parseCents, parseOrder } from './coffee.ts'

const plugins = [{ resourceId: 7, name: 'Demo' }]

test('parseCents accepts US$3 to US$500', () => {
  assert.equal(parseCents('3'), 300)
  assert.equal(parseCents('4.99'), 499)
  assert.equal(parseCents(' 5,50 '), 550)
  assert.equal(parseCents('500'), 50000)
  for (const bad of ['', '2.99', '500.01', '3.999', 'NaN', '-5', '1e2', '5/USD']) assert.equal(parseCents(bad), null, bad)
})

test('couponPercent tiers', () => {
  assert.deepEqual([300, 499, 500, 1999, 2000].map(couponPercent), [0, 0, 40, 40, 80])
})

test('parseOrder trims and keeps the plugin only when there is a coupon', () => {
  assert.deepEqual(parseOrder({ amount: '5', name: ' Ana ', message: ' hi ', resourceId: 7 }, plugins), {
    cents: 500, name: 'Ana', message: 'hi', resourceId: 7,
  })
  assert.deepEqual(parseOrder({ amount: '3', resourceId: 7 }, plugins), { cents: 300, name: '', message: '', resourceId: null })
})

test('parseOrder rejects bad input', () => {
  for (const body of [
    null, 'x', {}, { amount: 5 }, { amount: '2' },
    { amount: '3', name: 'a'.repeat(41) },
    { amount: '3', message: 'a'.repeat(281) },
    { amount: '3', name: 5 },
    { amount: '5' },
    { amount: '5', resourceId: 8 },
  ]) {
    assert.ok('error' in parseOrder(body, plugins), JSON.stringify(body))
  }
})

test('formatUsd keeps two decimals only when there are cents', () => {
  assert.deepEqual([500, 750, 799, 50000].map(formatUsd), ['US$5', 'US$7.50', 'US$7.99', 'US$500'])
})

test('coffeeSize picks the wall icon by amount', () => {
  assert.deepEqual(
    [300, 499, 500, 999, 1000, 1999, 2000, 50000].map(coffeeSize),
    ['small', 'small', 'medium', 'medium', 'large', 'large', 'bag', 'bag'],
  )
})
