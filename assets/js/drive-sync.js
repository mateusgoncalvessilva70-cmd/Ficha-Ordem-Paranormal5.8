/*
 * Login com Google + sincronização das fichas com o Google Drive.
 *
 * - As fichas continuam sendo gravadas no localStorage (o app não muda).
 * - Quando há conta logada, cada gravação/exclusão de ficha é enviada ao
 *   Google Drive, na pasta oculta do próprio app (scope drive.appdata).
 *   Essa pasta só o app enxerga e fica vinculada à conta Google.
 * - Ao entrar, as fichas da conta são baixadas. Fichas criadas sem login
 *   neste navegador são enviadas para a conta.
 * - Ao sair, as fichas são removidas do navegador (ficam salvas na conta).
 */
(function () {
  'use strict';

  var CLIENT_ID = '162548577613-8kg7nsqmdfadjhad7alsf7bu1sdhg1lm.apps.googleusercontent.com';
  var SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.appdata';

  var FICHA_PREFIX = 'ficha-ordem-agente:';   // chave local de cada ficha: prefixo + id
  var LIST_KEY = 'ficha-agentes-list';        // lista local de fichas [{id, criadoEm}]
  var ACCOUNT_KEY = 'fop-conta';              // conta logada (sub, email, name, picture)
  var PENDING_KEY = 'fop-sync-pendentes';     // envios pendentes {id: 'up'|'del'}

  var DRIVE_URL = 'https://www.googleapis.com/drive/v3/files';
  var UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';

  var ls = window.localStorage;
  var proto = Storage.prototype;
  var rawGet = proto.getItem, rawSet = proto.setItem, rawRemove = proto.removeItem;

  var state = {
    account: null,      // conta logada, ou null (modo sem login)
    token: null,
    tokenExp: 0,
    client: null,       // cliente de token do Google
    gisP: null,         // promise do carregamento do Google
    synced: false,      // true depois da primeira sincronização da sessão
    fileIds: {},        // id da ficha -> id do arquivo no Drive
    queue: {},          // id -> 'up' | 'del' (envios pendentes)
    timer: null,
    busy: false,
    resolveTok: null,
    rejectTok: null
  };

  /* ---------- utilitários ---------- */
  function isFichaKey(k) {
    return typeof k === 'string' && k.indexOf(FICHA_PREFIX) === 0 && k.length > FICHA_PREFIX.length;
  }
  function idOf(k) { return k.slice(FICHA_PREFIX.length); }
  function safeParse(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function msg(e) { return (e && e.message) ? e.message : String(e); }
  function localList() { var l = safeParse(rawGet.call(ls, LIST_KEY)); return Array.isArray(l) ? l : []; }

  /* ---------- interceptação das gravações do app ---------- */
  proto.setItem = function (k, v) {
    rawSet.call(this, k, v);
    if (this === ls && isFichaKey(k)) enqueue(idOf(k), 'up');
  };
  proto.removeItem = function (k) {
    rawRemove.call(this, k);
    if (this === ls && isFichaKey(k)) enqueue(idOf(k), 'del');
  };

  function enqueue(id, op) {
    if (!state.account) return;               // sem login: só fica no navegador
    state.queue[id] = op;
    savePending();
    schedule(800);
  }
  function savePending() {
    try { rawSet.call(ls, PENDING_KEY, JSON.stringify(state.queue)); } catch (e) {}
  }
  function schedule(ms) {
    if (!state.account || !state.synced) return;
    clearTimeout(state.timer);
    state.timer = setTimeout(flush, ms == null ? 800 : ms);
  }

  /* envia um envio pendente por vez (sem sobrepor requisições) */
  function flush() {
    if (!state.account || !state.synced || state.busy) return;
    var ids = Object.keys(state.queue);
    if (!ids.length) return;
    var id = ids[0], op = state.queue[id];
    state.busy = true;
    var p = op === 'del' ? driveDelete(id) : driveUpsert(id);
    p.then(function () {
      if (state.queue[id] === op) delete state.queue[id];
      savePending();
      state.busy = false;
      setStatus();
      if (Object.keys(state.queue).length) schedule(0);
    }, function (err) {
      state.busy = false;
      console.warn('[Drive] envio falhou:', msg(err));
      setStatus('Sem conexão com o Drive. Tentando de novo...');
      schedule(15000);
    });
  }

  /* ---------- token / requisições ao Google ---------- */
  function initGis() {
    return new Promise(function (resolve, reject) {
      var tries = 0;
      (function check() {
        if (window.google && google.accounts && google.accounts.oauth2) {
          state.client = google.accounts.oauth2.initTokenClient({
            client_id: CLIENT_ID,
            scope: SCOPES,
            callback: function (resp) {
              var res = state.resolveTok, rej = state.rejectTok;
              state.resolveTok = state.rejectTok = null;
              if (resp && resp.access_token) { if (res) res(resp); }
              else if (rej) rej(new Error((resp && resp.error) || 'login não concluído'));
            },
            error_callback: function (err) {
              var rej = state.rejectTok;
              state.resolveTok = state.rejectTok = null;
              if (rej) rej(new Error((err && err.type) || 'login não concluído'));
            }
          });
          resolve();
          return;
        }
        if (++tries > 100) return reject(new Error('o script do Google não carregou (verifique a conexão)'));
        setTimeout(check, 150);
      })();
    });
  }

  function requestToken(prompt) {
    return new Promise(function (resolve, reject) {
      if (!state.client) return reject(new Error('login do Google indisponível'));
      state.resolveTok = resolve;
      state.rejectTok = reject;
      state.client.requestAccessToken({ prompt: prompt });
    }).then(function (resp) {
      state.token = resp.access_token;
      state.tokenExp = Date.now() + (Number(resp.expires_in) || 3600) * 1000 - 60000;
      return state.token;
    });
  }

  function ensureToken() {
    if (state.token && Date.now() < state.tokenExp) return Promise.resolve(state.token);
    return requestToken('');                  // renovação silenciosa
  }

  /* requisição autenticada; renova o token uma vez se vier 401 */
  function api(url, opts, retried) {
    opts = opts || {};
    return ensureToken().then(function (tok) {
      var headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + tok });
      return fetch(url, Object.assign({}, opts, { headers: headers }));
    }).then(function (r) {
      if (r.status === 401 && !retried) { state.token = null; return api(url, opts, true); }
      if (!r.ok) { var e = new Error('Drive respondeu ' + r.status); e.status = r.status; throw e; }
      return r;
    });
  }

  function fetchAccount() {
    return api('https://www.googleapis.com/oauth2/v3/userinfo').then(function (r) { return r.json(); });
  }

  /* ---------- Drive: operações sobre as fichas ---------- */
  function listFiles() {
    var q = "name contains '" + FICHA_PREFIX + "'";
    var url = DRIVE_URL + '?spaces=appDataFolder&pageSize=1000&fields=files(id,name,modifiedTime)&q=' + encodeURIComponent(q);
    return api(url).then(function (r) { return r.json(); }).then(function (d) {
      var best = {};
      (d.files || []).forEach(function (f) {
        var id = f.name.slice(FICHA_PREFIX.length).replace(/\.json$/, '');
        if (!best[id] || (f.modifiedTime || '') > (best[id].modifiedTime || '')) best[id] = f;
      });
      return best;
    });
  }

  function refreshIndex() {
    return listFiles().then(function (best) {
      state.fileIds = {};
      Object.keys(best).forEach(function (id) { state.fileIds[id] = best[id].id; });
      return best;
    });
  }

  function findFileId(id) {
    if (state.fileIds[id]) return Promise.resolve(state.fileIds[id]);
    return refreshIndex().then(function () { return state.fileIds[id] || null; });
  }

  function createFile(id, body) {
    var boundary = 'fop' + Date.now().toString(36) + Math.random().toString(36).slice(2);
    var meta = JSON.stringify({ name: FICHA_PREFIX + id + '.json', parents: ['appDataFolder'] });
    var multipart = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta +
      '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + body +
      '\r\n--' + boundary + '--';
    return api(UPLOAD_URL + '?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: multipart
    }).then(function (r) { return r.json(); }).then(function (f) { state.fileIds[id] = f.id; });
  }

  function updateFile(fid, body) {
    return api(UPLOAD_URL + '/' + fid + '?uploadType=media&fields=id', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: body
    });
  }

  function driveUpsert(id) {
    var raw = rawGet.call(ls, FICHA_PREFIX + id);
    if (raw === null) return Promise.resolve();      // já foi apagada localmente
    var ficha = safeParse(raw);
    var entry = localList().filter(function (e) { return e.id === id; })[0] || {};
    var body = JSON.stringify({ id: id, criadoEm: entry.criadoEm || new Date().toISOString(), ficha: ficha });
    return findFileId(id).then(function (fid) {
      if (!fid) return createFile(id, body);
      return updateFile(fid, body).catch(function (err) {
        if (err.status === 404) { delete state.fileIds[id]; return createFile(id, body); }
        throw err;
      });
    });
  }

  function driveDelete(id) {
    return findFileId(id).then(function (fid) {
      if (!fid) return;
      return api(DRIVE_URL + '/' + fid, { method: 'DELETE' }).then(function () {
        delete state.fileIds[id];
      }, function (err) {
        if (err.status === 404) { delete state.fileIds[id]; return; }
        throw err;
      });
    });
  }

  /* baixa tudo da conta e junta com as fichas deste navegador */
  function reconcile() {
    setStatus('Sincronizando com o Google Drive...');
    var remoteIds = [];
    return listFiles().then(function (best) {
      state.fileIds = {};
      remoteIds = Object.keys(best);
      remoteIds.forEach(function (id) { state.fileIds[id] = best[id].id; });
      return Promise.all(remoteIds.map(function (id) {
        return api(DRIVE_URL + '/' + best[id].id + '?alt=media')
          .then(function (r) { return r.json(); })
          .then(function (data) { return { id: id, data: data || {} }; });
      }));
    }).then(function (remotes) {
      var localIds = [];
      for (var i = 0; i < ls.length; i++) {
        var k = ls.key(i);
        if (isFichaKey(k)) localIds.push(idOf(k));
      }
      var entries = {};
      localList().forEach(function (e) { entries[e.id] = e; });

      var keep = {};
      localIds.forEach(function (id) { keep[id] = true; });

      remotes.forEach(function (r) {
        var id = r.id, remote = r.data.ficha || {};
        if (state.queue[id] === 'del') return;          // apagada aqui e ainda não enviada
        var local = safeParse(rawGet.call(ls, FICHA_PREFIX + id));
        if (local && (local.savedAt || 0) > (remote.savedAt || 0)) {
          state.queue[id] = 'up';                       // cópia deste navegador é mais nova
        } else {
          rawSet.call(ls, FICHA_PREFIX + id, JSON.stringify(remote));
        }
        keep[id] = true;
        entries[id] = { id: id, criadoEm: r.data.criadoEm || (entries[id] && entries[id].criadoEm) || new Date().toISOString() };
      });

      localIds.forEach(function (id) {
        if (remoteIds.indexOf(id) === -1) state.queue[id] = 'up';   // só existe aqui: envia para a conta
      });

      var list = Object.keys(keep).map(function (id) {
        return entries[id] || { id: id, criadoEm: new Date().toISOString() };
      });
      rawSet.call(ls, LIST_KEY, JSON.stringify(list));
      savePending();
      state.synced = true;
      setStatus();
      schedule(0);
    });
  }

  /* ---------- conta ---------- */
  function wipeLocal() {
    var keys = [];
    for (var i = 0; i < ls.length; i++) {
      var k = ls.key(i);
      if (isFichaKey(k)) keys.push(k);
    }
    keys.forEach(function (k) { rawRemove.call(ls, k); });
    rawRemove.call(ls, LIST_KEY);
    state.queue = {};
    state.fileIds = {};
  }

  function adoptAccount(u) {
    if (state.account && state.account.sub !== u.sub) wipeLocal();   // trocou de conta: não mistura
    state.account = { sub: u.sub, email: u.email || '', name: u.name || '', picture: u.picture || '' };
    rawSet.call(ls, ACCOUNT_KEY, JSON.stringify(state.account));
    state.synced = false;
    renderUi();
  }

  function onLoginClick() {
    if (state.account) { signOut(); return; }
    setStatus('Abrindo o login do Google...');
    state.gisP
      .then(function () { return requestToken('select_account'); })
      .then(fetchAccount)
      .then(function (u) { adoptAccount(u); return reconcile(); })
      .then(refreshLobby)
      .catch(function (e) { setStatus('Não foi possível entrar: ' + msg(e)); });
  }

  function signOut() {
    var pend = Object.keys(state.queue).length;
    if (pend && !window.confirm('Há ' + pend + ' ficha(s) com alterações ainda não enviadas ao Google Drive. Sair mesmo assim? Elas serão removidas deste navegador.')) return;
    clearTimeout(state.timer);
    wipeLocal();
    rawRemove.call(ls, ACCOUNT_KEY);
    rawRemove.call(ls, PENDING_KEY);
    state.account = null;
    state.token = null;
    state.tokenExp = 0;
    state.synced = false;
    renderUi();
    setStatus('Você saiu. Sem login, as fichas ficam só neste navegador.');
    if (window.location.hash) window.location.hash = '';
    refreshLobby();
  }

  function restore() {
    var saved = safeParse(rawGet.call(ls, ACCOUNT_KEY));
    state.queue = safeParse(rawGet.call(ls, PENDING_KEY)) || {};
    renderUi();
    if (!saved || !saved.sub) return;
    state.account = saved;
    renderUi();
    setStatus('Reconectando à conta...');
    state.gisP
      .then(function () { return requestToken(''); })   // silencioso; se falhar, pede login
      .then(fetchAccount)
      .then(function (u) { adoptAccount(u); return reconcile(); })
      .then(refreshLobby)
      .catch(function (e) {
        setStatus('Clique em "Sair" e entre de novo para sincronizar (' + msg(e) + ').');
      });
  }

  /* ---------- interface ---------- */
  function $id(id) { return document.getElementById(id); }

  function renderUi() {
    var b = $id('btnLogin');
    if (!b) return;
    if (state.account) {
      b.textContent = 'Sair (' + (state.account.email || state.account.name || 'conta') + ')';
      b.title = 'Sair da conta Google';
    } else {
      b.textContent = 'Entrar com Google';
      b.title = 'Entre com sua conta Google para salvar as fichas na conta';
    }
  }

  function defaultStatus() {
    return state.account
      ? 'Salvo na conta ' + (state.account.email || 'Google') + ' (Google Drive)'
      : 'Sem login: fichas salvas só neste navegador';
  }

  function setStatus(text) {
    var s = $id('loginStatus');
    if (s) s.textContent = text || defaultStatus();
  }

  function refreshLobby() {
    try {
      if (typeof window.loadAgents === 'function') {
        window.loadAgents().then(function () {
          if (typeof window.renderLobby === 'function') window.renderLobby();
        });
      }
    } catch (e) {}
  }

  function init() {
    var btn = $id('btnLogin');
    if (!btn) return;
    btn.addEventListener('click', onLoginClick);
    state.gisP = initGis();
    state.gisP.catch(function () {});
    restore();
    setStatus();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
