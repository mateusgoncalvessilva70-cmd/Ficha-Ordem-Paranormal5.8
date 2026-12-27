/**
 * store.js — Camada de persistência das fichas.
 *
 * As fichas são salvas no localStorage do navegador, mas **separadas por
 * conta** usando o identificador estável do Google (`sub`):
 *
 *   fop5:fichas:<sub>        -> fichas da conta logada
 *   fop5:fichas:device       -> fichas do dispositivo (sem login)
 *
 * Assim, ao fazer login com o Gmail, o usuário vê apenas as fichas da
 * própria conta, independentemente do dispositivo/navegador (desde que
 * use a mesma conta). O modo "dispositivo" continua disponível para quem
 * não quiser logar, mas fica isolado da conta.
 *
 * Observação: localStorage é por-navegador/por-dispositivo. Para sincronia
 * real entre dispositivos seria necessário um backend; este app separa os
 * dados por conta para evitar misturar fichas de pessoas diferentes e para
 * que, ao logar, o usuário já comece com o seu próprio conjunto de fichas.
 */
(function (global) {
  "use strict";

  const DEVICE_KEY = "fop5:fichas:device";

  function resolveKey(accountId) {
    if (accountId) return "fop5:fichas:" + String(accountId);
    return DEVICE_KEY;
  }

  function readAll(accountId) {
    const key = resolveKey(accountId);
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      console.warn("Falha ao ler fichas:", e);
      return [];
    }
  }

  function writeAll(accountId, list) {
    const key = resolveKey(accountId);
    localStorage.setItem(key, JSON.stringify(list));
  }

  function uid() {
    return "f_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function list(accountId) {
    return readAll(accountId);
  }

  function get(accountId, id) {
    return readAll(accountId).find((f) => f.id === id) || null;
  }

  function save(accountId, ficha) {
    const list = readAll(accountId);
    const idx = list.findIndex((f) => f.id === ficha.id);
    if (idx >= 0) list[idx] = ficha;
    else list.push(ficha);
    writeAll(accountId, list);
    return ficha;
  }

  function remove(accountId, id) {
    const list = readAll(accountId).filter((f) => f.id !== id);
    writeAll(accountId, list);
    return id;
  }

  function duplicate(accountId, id) {
    const f = get(accountId, id);
    if (!f) return null;
    const copy = JSON.parse(JSON.stringify(f));
    copy.id = uid();
    copy.nome = (copy.nome || "Personagem") + " (cópia)";
    copy.atualizadoEm = Date.now();
    return save(accountId, copy);
  }

  /**
   * Move as fichas salvas no dispositivo para a conta atual (após login).
   * Retorna a quantidade movida.
   */
  function mergeDeviceIntoAccount(accountId) {
    if (!accountId) return 0;
    const device = readAll(null);
    if (!device.length) return 0;
    const account = readAll(accountId);
    const existingIds = new Set(account.map((f) => f.id));
    let moved = 0;
    device.forEach((f) => {
      if (!existingIds.has(f.id)) {
        account.push(f);
        moved++;
      }
    });
    writeAll(accountId, account);
    writeAll(null, []); // limpa o dispositivo
    return moved;
  }

  global.Store = {
    list,
    get,
    save,
    remove,
    duplicate,
    mergeDeviceIntoAccount,
    uid,
    DEVICE_KEY
  };
})(window);
