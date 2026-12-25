import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const html = readFileSync(new URL('../public/invite.html', import.meta.url), 'utf8')
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1]

function page(code, response = { ok: true, status: 204 }) {
  const calls = []
  const button = { addEventListener(name, handler) { this[name] = handler } }
  const status = {}
  const context = {
    location: { hash: '#' + code, replace: path => calls.push(['redirect', path]) },
    history: { replaceState: (...args) => calls.push(['history', ...args]) },
    document: { getElementById: id => id === 'accept' ? button : status },
    fetch: async (...args) => { calls.push(['fetch', ...args]); return response },
  }
  vm.runInNewContext(source, context)
  return { calls, button, status }
}

test('opening an invitation removes the secret from history without consuming it', () => {
  const { calls } = page('a'.repeat(64))
  assert.deepEqual(calls, [['history', null, '', '/invite']])
})

test('explicit acceptance posts the fragment token and then opens the website', async () => {
  const code = 'a'.repeat(64)
  const { calls, button } = page(code)
  await button.click()
  const [, url, options] = calls.find(call => call[0] === 'fetch')
  assert.equal(url, '/api/users/site-access/accept')
  assert.equal(options.method, 'POST')
  assert.equal(options.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(options.body), { code })
  assert.deepEqual(calls.at(-1), ['redirect', '/'])
})

test('invalid links and expired invitations never redirect to protected pages', async () => {
  const invalid = page('<script>untrusted</script>')
  assert.equal(invalid.button.hidden, true)
  assert.equal(invalid.calls.some(call => call[0] === 'fetch'), false)
  const expired = page('b'.repeat(64), { ok: false, status: 403 })
  await expired.button.click()
  assert.ok(expired.status.textContent.includes('отозвано'))
  assert.equal(expired.calls.some(call => call[0] === 'redirect'), false)
})

test('a temporary outage leaves the acceptance button available for retry', async () => {
  const { button, status, calls } = page('c'.repeat(64), { ok: false, status: 503 })
  await button.click()
  assert.equal(button.disabled, false)
  assert.ok(status.textContent.includes('временно'))
  assert.equal(calls.some(call => call[0] === 'redirect'), false)
})
