// Testes da sincronização com o Google Drive usando um Drive simulado.
// Rodar: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'drive-sync.js'), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

class MockStorage {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

// Drive falso: arquivos da pasta appDataFolder por conta
function fakeDrive() {
  const accounts = {}; // sub -> { files: Map(fid -> {name, modifiedTime, content}) }
  let seq = 0;
  let current = null; // sub logado no "Google"
  const calls = [];
  const resp = (status, obj) => ({
    ok: status >= 200 && status < 300, status,
    json: async () => obj, text: async () => JSON.stringify(obj),
  });
  const files = () => accounts[current].files;
  async function fetch(url, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    calls.push(method + ' ' + url.split('?')[0]);
    const auth = opts.headers && opts.headers.Authorization;
    if (!auth || !auth.startsWith('Bearer tok-')) return resp(401, {});
    if (url.startsWith('https://www.googleapis.com/oauth2/v3/userinfo')) {
      return resp(200, { sub: current, email: current + '@gmail.com', name: current });
    }
    if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
      if (method === 'POST') {
        const boundary = opts.headers['Content-Type'].split('boundary=')[1];
        const parts = opts.body.split('--' + boundary).filter((p) => p.includes('{'));
        const meta = JSON.parse(parts[0].split('\r\n\r\n')[1].trim());
        const content = parts[1].split('\r\n\r\n')[1].trim();
        const fid = 'f' + (++seq);
        files().set(fid, { name: meta.name, modifiedTime: new Date().toISOString(), content });
        return resp(200, { id: fid });
      }
      if (method === 'PATCH') {
        const fid = url.split('/files/')[1].split('?')[0];
        if (!files().has(fid)) return resp(404, {});
        const f = files().get(fid);
        f.content = opts.body; f.modifiedTime = new Date().toISOString();
        return resp(200, { id: fid });
      }
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/files')) {
      if (method === 'GET' && url.includes('alt=media')) {
        const fid = url.split('/files/')[1].split('?')[0];
        return resp(200, JSON.parse(files().get(fid).content));
      }
      if (method === 'GET') {
        const list = [...files().entries()]
          .map(([id, f]) => ({ id, name: f.name, modifiedTime: f.modifiedTime }));
        return resp(200, { files: list });
      }
      if (method === 'DELETE') {
        const fid = url.split('/files/')[1].split('?')[0];
        if (!files().has(fid)) return resp(404, {});
        files().delete(fid);
        return resp(204, {});
      }
    }
    return resp(404, {});
  }
  return {
    accounts, calls, fetch,
    login(sub) { current = sub; if (!accounts[sub]) accounts[sub] = { files: new Map() }; },
    remoteFichas(sub) {
      const out = {};
      for (const f of (accounts[sub] ? accounts[sub].files.values() : [])) {
        out[f.name] = JSON.parse(f.content);
      }
      return out;
    },
  };
}

// Carrega o módulo num contexto isolado, com um localStorage próprio
function load({ drive, googleUser, local = {} }) {
  const ls = new MockStorage();
  for (const [k, v] of Object.entries(local)) ls.m.set(k, v);
  const elements = {};
  const mkEl = () => {
    const h = {};
    return { textContent: '', title: '', addEventListener(ev, fn) { h[ev] = fn; }, click() { h.click(); } };
  };
  elements.btnLogin = mkEl();
  elements.loginStatus = mkEl();
  let tokenN = 0;
  const google = {
    accounts: { oauth2: {
      initTokenClient(cfg) {
        return {
          requestAccessToken(opts) {
            if (googleUser.current === null) {
              setTimeout(() => cfg.error_callback({ type: 'popup_closed' }), 0);
              return;
            }
            drive.login(googleUser.current);
            const tok = 'tok-' + (++tokenN);
            setTimeout(() => cfg.callback({ access_token: tok, expires_in: 3600 }), 0);
          },
        };
      },
    } },
  };
  const sandbox = {
    Storage: MockStorage,
    console,
    setTimeout, clearTimeout,
    fetch: (u, o) => drive.fetch(u, o),
    confirm: () => true,
    location: { hash: '' },
    document: {
      readyState: 'complete',
      getElementById: (id) => elements[id] || null,
      addEventListener() {},
    },
    google,
    loadAgents: () => Promise.resolve([]),
    renderLobby: () => {},
  };
  sandbox.window = sandbox;
  sandbox.localStorage = ls;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox);
  return { ls, elements, sandbox };
}

const ficha = (nome, savedAt = Date.now()) => JSON.stringify({ nome, savedAt });
const FP = 'ficha-ordem-agente:';

test('sem login: fichas ficam só no navegador', async () => {
  const drive = fakeDrive();
  const g = { current: 'alice' };
  const { ls } = load({ drive, googleUser: g });
  await wait(50);
  ls.setItem(FP + 'a1', ficha('Kian'));
  await wait(1000);
  assert.equal(drive.calls.length, 0);
});

test('login envia a ficha do dispositivo para a conta', async () => {
  const drive = fakeDrive();
  const g = { current: 'alice' };
  const { ls, elements } = load({ drive, googleUser: g, local: { [FP + 'a1']: ficha('Kian'), 'ficha-agentes-list': JSON.stringify([{ id: 'a1', criadoEm: '2026-01-01T00:00:00.000Z' }]) } });
  await wait(20);
  await elements.btnLogin.click();
  await wait(1500);
  assert.equal(elements.btnLogin.textContent, 'Sair (alice@gmail.com)');
  assert.deepEqual(Object.keys(drive.remoteFichas('alice')), ['ficha-ordem-agente:a1.json']);
  assert.equal(drive.remoteFichas('alice')['ficha-ordem-agente:a1.json'].ficha.nome, 'Kian');
  assert.equal(JSON.parse(ls.getItem('ficha-agentes-list'))[0].id, 'a1');
});

test('alterações e exclusões depois do login chegam ao Drive', async () => {
  const drive = fakeDrive();
  const g = { current: 'alice' };
  const { ls, elements } = load({ drive, googleUser: g });
  await wait(20);
  await elements.btnLogin.click();
  await wait(50);
  ls.setItem(FP + 'b2', ficha('Nova'));
  await wait(1200);
  assert.equal(drive.remoteFichas('alice')['ficha-ordem-agente:b2.json'].ficha.nome, 'Nova');
  ls.setItem(FP + 'b2', ficha('Editada'));
  await wait(1200);
  assert.equal(drive.remoteFichas('alice')['ficha-ordem-agente:b2.json'].ficha.nome, 'Editada');
  ls.removeItem(FP + 'b2');
  await wait(1200);
  assert.equal(drive.remoteFichas('alice')['ficha-ordem-agente:b2.json'], undefined);
});

test('outro computador: login baixa as fichas da conta', async () => {
  const drive = fakeDrive();
  drive.login('alice');
  drive.accounts.alice.files.set('f9', { name: 'ficha-ordem-agente:z9.json', modifiedTime: 'x', content: JSON.stringify({ id: 'z9', criadoEm: '2026-02-02T00:00:00.000Z', ficha: { nome: 'Remota', savedAt: 5 } }) });
  const g = { current: 'alice' };
  const { ls, elements } = load({ drive, googleUser: g });
  await wait(20);
  await elements.btnLogin.click();
  await wait(100);
  assert.equal(JSON.parse(ls.getItem(FP + 'z9')).nome, 'Remota');
  assert.equal(JSON.parse(ls.getItem('ficha-agentes-list'))[0].id, 'z9');
});

test('conflito: a cópia local mais nova vence e sobe para o Drive', async () => {
  const drive = fakeDrive();
  drive.login('alice');
  drive.accounts.alice.files.set('f9', { name: 'ficha-ordem-agente:z9.json', modifiedTime: 'x', content: JSON.stringify({ id: 'z9', criadoEm: 'c', ficha: { nome: 'Velha', savedAt: 5 } }) });
  const g = { current: 'alice' };
  const { ls, elements } = load({ drive, googleUser: g, local: { [FP + 'z9']: ficha('Nova local', 99) } });
  await wait(20);
  await elements.btnLogin.click();
  await wait(1500);
  assert.equal(JSON.parse(ls.getItem(FP + 'z9')).nome, 'Nova local');
  assert.equal(drive.remoteFichas('alice')['ficha-ordem-agente:z9.json'].ficha.nome, 'Nova local');
});

test('sair limpa o navegador e a próxima conta não vê as fichas anteriores', async () => {
  const drive = fakeDrive();
  const g = { current: 'alice' };
  const { ls, elements } = load({ drive, googleUser: g, local: { [FP + 'a1']: ficha('Kian') } });
  await wait(20);
  await elements.btnLogin.click();
  await wait(1200);
  await elements.btnLogin.click(); // sair
  await wait(50);
  assert.equal(ls.getItem(FP + 'a1'), null);
  assert.equal(elements.btnLogin.textContent, 'Entrar com Google');
  // entra com outra conta
  g.current = 'bob';
  await elements.btnLogin.click();
  await wait(100);
  assert.equal(ls.getItem(FP + 'a1'), null);
  assert.deepEqual(drive.remoteFichas('bob'), {});
  // a ficha da Alice continua salva na conta dela
  assert.equal(Object.keys(drive.remoteFichas('alice')).length, 1);
});

test('reabrir a página mantém a conta e reconecta em silêncio', async () => {
  const drive = fakeDrive();
  const g = { current: 'alice' };
  const first = load({ drive, googleUser: g });
  await wait(20);
  await first.elements.btnLogin.click();
  await wait(100);
  const saved = { [FP + 'k1']: ficha('Kian'), 'fop-conta': first.ls.getItem('fop-conta'), 'ficha-agentes-list': '[]' };
  const again = load({ drive, googleUser: g, local: saved });
  await wait(300);
  assert.equal(again.elements.btnLogin.textContent, 'Sair (alice@gmail.com)');
});
