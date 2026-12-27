// Pure-logic checks, no Vivaldi needed: node mods/js/containers/test-core.mjs
import assert from 'node:assert/strict';
import './containers-core.js';
const { parse, put, headerFor, rulesFor, blockRules, siteFor, siteOf, pac, proxyToPac } = globalThis.ContainersCore;
const jar = (...lines) => lines.reduce((l, [s, u]) => { const c = parse(s, u); return c ? put(l, c) : l; }, []);
const S = 'https://www.shop.com/a/b';

assert.equal(parse('a=1', S).path, '/a');
assert.equal(parse('a=1; Domain=com', S), null);
assert.equal(parse('a=1; Domain=co.uk', 'https://x.co.uk/'), null);
assert.equal(parse('a=1; Domain=evil.com', S), null);
assert.equal(parse('a=1; Secure', 'http://shop.com/'), null);
assert.ok(parse('a=1; Secure', 'http://127.0.0.1:1/'));
assert.equal(parse('a=1; SameSite=None', S), null);
assert.equal(parse('__Host-a=1; Secure', S), null);
assert.ok(parse('__Host-a=1; Secure; Path=/', S));
assert.equal(parse('a=1; HttpOnly', S, { js: true }), null);
assert.equal(parse('a=b=c; Path=/', S).value, 'b=c');

const l = jar(['h=1; Path=/', S], ['d=2; Path=/; Domain=shop.com', S], ['p=3; Path=/acc', S], ['n=4; Path=/; SameSite=None; Secure', S]);
assert.equal(headerFor(l, 'https://www.shop.com/'), 'h=1; d=2; n=4');
assert.equal(headerFor(l, 'https://m.shop.com/'), 'd=2'); // host-only stays home
assert.equal(headerFor(l, 'https://www.shop.com/acc/x'), 'p=3; h=1; d=2; n=4');
assert.equal(headerFor(l, 'https://www.shop.com/account'), 'h=1; d=2; n=4');
assert.equal(headerFor(l, 'https://www.shop.com/', { ctx: 'cross' }), 'n=4');
assert.equal(put(l, parse('h=; Max-Age=0; Path=/', S)).length, 3);
const http = jar(['x=1; HttpOnly; Path=/', S]);
assert.equal(put(http, parse('x=2; Path=/', S), { js: true })[0].value, '1');

// The rule that wins for a request must carry exactly the cookies a browser would send.
const rules = rulesFor({ tabIds: [7], cookies: l, prefix: 'P' });
const winner = (url, { third = false, type = 'main_frame', method = 'get' } = {}) => {
  const u = new URL(url), re = f => new RegExp((f.startsWith('||') ? '^\\w+://([^/]*\\.)?' : f.startsWith('|') ? '^' : '')
    + f.replace(/^\|+/, '').replace(/[.?+()[\]{}$\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\^/g, '([^\\w.%-]|$)'));
  return rules.filter(r => r.action.requestHeaders?.[0].header === 'cookie' && r.condition.resourceTypes.includes(type)
    && (!r.condition.requestDomains || r.condition.requestDomains.some(d => u.hostname === d || u.hostname.endsWith('.' + d)))
    && (!r.condition.urlFilter || re(r.condition.urlFilter).test(url)) && (!r.condition.domainType || third)
    && !r.condition.excludedRequestMethods?.includes(method)).sort((a, b) => b.priority - a.priority)[0].action.requestHeaders[0].value;
};
for (const url of ['https://www.shop.com/', 'https://m.shop.com/x', 'https://www.shop.com/acc/x', 'https://shop.com/', 'http://www.shop.com/', 'https://www.shop.com:8443/acc'])
  assert.equal(winner(url) ?? '', headerFor(l, url), url);
assert.equal(winner('https://www.shop.com/', { third: true, type: 'image' }), 'n=4');
assert.equal(winner('https://other.com/'), undefined);
assert.equal(winner('https://www.shop.com/', { third: true, method: 'post' }), 'h=1; d=2; n=4'); // no SameSite: allowed on a cross-site form post

const b = blockRules({ sites: { 'a.com': { id: 'w' }, 'm.a.com': { id: 'p' } }, tabsOf: id => (id === 'w' ? [1] : []), exempt: { 5: ['a.com'] }, limited: ['w'], known: [1, 5], hosts: ['z.com'] });
assert.deepEqual(b[1].condition, { resourceTypes: ['main_frame'], requestDomains: ['a.com'], excludedRequestDomains: ['m.a.com'], excludedTabIds: [1, 5] });
assert.equal(b.length, 5);
assert.equal(siteFor({ 'a.com': 1, 'm.a.com': 1 }, 'x.m.a.com'), 'm.a.com');
assert.equal(siteOf('a.b.co.uk'), 'b.co.uk');
assert.equal(proxyToPac('socks5://1.2.3.4:1080'), 'SOCKS5 1.2.3.4:1080');
assert.equal(proxyToPac('javascript:1'), null);
assert.equal(pac([{ id: 'w' }], { 'a.com': { id: 'w' } }), null);
const find = new Function('dnsDomainIs', pac([{ id: 'w', proxy: 'PROXY h:1' }], { 'a.com': { id: 'w' } }) + ';return FindProxyForURL')((h, d) => h.endsWith(d));
assert.deepEqual([find('', 'x.a.com'), find('', 'b.com')], ['PROXY h:1', 'DIRECT']);
console.log('core: all checks passed');
