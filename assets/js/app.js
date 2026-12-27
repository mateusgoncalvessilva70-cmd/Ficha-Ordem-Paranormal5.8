/**
 * app.js — Lógica da interface e orquestração do app.
 *
 * Fluxo principal:
 *  1. Inicializa o login do Google (se configurado).
 *  2. Define a "conta atual" a partir da sessão (sub) ou usa modo
 *     dispositivo (accountId = null).
 *  3. Carrega a lista de fichas daquela conta e permite criar/editar/salvar.
 */
(function () {
  "use strict";

  const state = {
    accountId: null,
    profile: null,
    fichas: [],
    current: null
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  /* ---------------- Conta / Login ---------------- */

  async function initAuth() {
    const res = await Auth.init({
      clientId: (window.FOP_CONFIG && window.FOP_CONFIG.GOOGLE_CLIENT_ID),
      onSignIn: handleSignIn,
      onSignOut: handleSignOut
    });

    if (!res.configured) {
      showConfigBanner();
      renderDeviceMode();
      return;
    }

    // Se já havia sessão salva, restaura.
    const session = Auth.getSession();
    if (session && session.sub) {
      state.profile = session;
      state.accountId = session.sub;
      renderUserChip(session);
    } else {
      // Renderiza o botão de login do Google.
      Auth.renderButton($("#login-btn"), { text: "signin_with" });
      renderDeviceMode();
    }
  }

  function showConfigBanner() {
    const b = $("#config-banner");
    b.classList.remove("hidden");
    b.innerHTML =
      "⚠ Login com Gmail ainda não configurado. Edite <b>assets/js/config.js</b> e cole seu " +
      "<b>Google OAuth Client ID</b> para ativar o login por conta. " +
      'Veja instruções em <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Google Cloud Console</a>. ' +
      "Enquanto isso, as fichas são salvas neste dispositivo.";
  }

  function renderUserChip(profile) {
    const area = $("#auth-area");
    area.innerHTML = "";
    const chip = document.createElement("div");
    chip.className = "user-chip";
    chip.innerHTML =
      (profile.picture ? `<img src="${profile.picture}" alt="">` : `<div style="width:30px;height:30px;border-radius:50%;background:var(--accent);display:grid;place-items:center;">👤</div>`) +
      `<div class="meta"><b>${escapeHtml(profile.name)}</b><span>${escapeHtml(profile.email)}</span></div>`;
    const out = document.createElement("button");
    out.className = "btn ghost small";
    out.textContent = "Sair";
    out.onclick = () => Auth.signOut();
    chip.appendChild(out);
    area.appendChild(chip);
  }

  function renderDeviceMode() {
    if (state.accountId) return;
    const note = $("#not-logged-note");
    note.classList.remove("hidden");
    note.innerHTML =
      "🔓 Você está no <b>modo dispositivo</b>: as fichas são salvas apenas neste navegador. " +
      "Faça login com o Gmail para salvar as fichas por <b>conta</b> e separá-las das de outros jogadores.";
  }

  function handleSignIn(profile) {
    state.profile = profile;
    state.accountId = profile.sub;
    renderUserChip(profile);
    $("#not-logged-note").classList.add("hidden");
    $("#config-banner").classList.add("hidden");

    // Migra fichas do dispositivo para a conta, se houver.
    const moved = Store.mergeDeviceIntoAccount(profile.sub);
    loadFichas();

    const b = $("#account-banner");
    b.classList.remove("hidden");
    b.innerHTML = `✅ Logado como <b>${escapeHtml(profile.name)}</b> (${escapeHtml(profile.email)}). ` +
      "Suas fichas agora ficam salvas por <b>conta</b>." +
      (moved > 0 ? ` ${moved} ficha(s) do dispositivo foram movidas para sua conta.` : "");
    toast("Login realizado");
  }

  function handleSignOut() {
    state.profile = null;
    state.accountId = null;
    state.fichas = [];
    state.current = null;
    $("#account-banner").classList.add("hidden");
    // Reinicia a área de login.
    const area = $("#auth-area");
    area.innerHTML = '<div id="login-btn"></div>';
    Auth.renderButton($("#login-btn"), { text: "signin_with" });
    renderDeviceMode();
    renderList();
    showEditorEmpty();
    toast("Sessão encerrada");
  }

  /* ---------------- Fichas ---------------- */

  function loadFichas() {
    state.fichas = Store.list(state.accountId);
    renderList();
  }

  function renderList() {
    const el = $("#ficha-list");
    el.innerHTML = "";
    if (!state.fichas.length) {
      const e = document.createElement("div");
      e.className = "empty";
      e.textContent = "Nenhuma ficha ainda.";
      el.appendChild(e);
      return;
    }
    state.fichas
      .slice()
      .sort((a, b) => (b.atualizadoEm || 0) - (a.atualizadoEm || 0))
      .forEach((f) => {
        const item = document.createElement("div");
        item.className = "ficha-item" + (state.current && state.current.id === f.id ? " active" : "");
        item.innerHTML =
          `<div class="info"><b>${escapeHtml(f.nome || "Sem nome")}</b>` +
          `<span>${escapeHtml(f.classe || "")}${f.nex ? " · NEX " + f.nex + "%" : ""}</span></div>`;
        const actions = document.createElement("div");
        actions.className = "actions";

        const dup = document.createElement("button");
        dup.className = "btn small ghost";
        dup.textContent = "⧉";
        dup.title = "Duplicar";
        dup.onclick = (ev) => { ev.stopPropagation(); duplicateFicha(f.id); };

        const del = document.createElement("button");
        del.className = "btn small danger";
        del.textContent = "🗑";
        del.title = "Excluir";
        del.onclick = (ev) => { ev.stopPropagation(); deleteFicha(f.id); };

        actions.appendChild(dup);
        actions.appendChild(del);
        item.appendChild(actions);
        item.onclick = () => openFicha(f.id);
        el.appendChild(item);
      });
  }

  function openFicha(id) {
    const f = Store.get(state.accountId, id);
    if (!f) return;
    state.current = JSON.parse(JSON.stringify(f));
    renderEditor();
    renderList();
  }

  function newFicha() {
    state.current = Ficha.defaultFicha();
    renderEditor();
    renderList();
    toast("Nova ficha criada — edite e salve");
  }

  function saveCurrent(showMsg) {
    if (!state.current) return;
    state.current.atualizadoEm = Date.now();
    if (!state.current.id) state.current.id = Store.uid();
    Store.save(state.accountId, state.current);
    loadFichas();
    if (showMsg) toast("Ficha salva ✔");
  }

  let autosaveTimer = null;
  function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => saveCurrent(false), 600);
  }

  function deleteFicha(id) {
    if (!confirm("Excluir esta ficha permanentemente?")) return;
    Store.remove(state.accountId, id);
    if (state.current && state.current.id === id) state.current = null;
    loadFichas();
    showEditorEmpty();
    toast("Ficha excluída");
  }

  function duplicateFicha(id) {
    const copy = Store.duplicate(state.accountId, id);
    if (copy) {
      loadFichas();
      toast("Ficha duplicada");
    }
  }

  function downloadCurrent() {
    if (!state.current) return;
    const data = JSON.stringify(state.current, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (state.current.nome || "ficha").replace(/\s+/g, "_") + ".json";
    a.click();
    URL.revokeObjectURL(url);
  }

  /* ---------------- Editor ---------------- */

  function showEditorEmpty() {
    $("#editor").classList.add("hidden");
    $("#editor-empty").classList.remove("hidden");
  }

  function renderEditor() {
    const f = state.current;
    if (!f) { showEditorEmpty(); return; }
    $("#editor-empty").classList.add("hidden");
    $("#editor").classList.remove("hidden");

    // Popula selects de classe se vazios.
    const classeSel = $("#f-classe");
    if (!classeSel.options.length) {
      Ficha.CLASSES.forEach((c) => {
        const o = document.createElement("option");
        o.value = c; o.textContent = c; classeSel.appendChild(o);
      });
    }

    $("#f-nome").value = f.nome || "";
    $("#f-jogador").value = f.jogador || "";
    $("#f-origem").value = f.origem || "";
    classeSel.value = f.classe || "Combatente";
    $("#f-trilha").value = f.trilha || "";
    $("#f-nex").value = f.nex || 0;
    $("#f-patente").textContent = Ficha.patente(f.nex);

    // Atributos
    const atrWrap = $("#atributos");
    atrWrap.innerHTML = "";
    Ficha.ATRIBUTOS.forEach((a) => {
      const block = document.createElement("div");
      block.className = "atr-block";
      block.innerHTML =
        `<div class="name">${a}</div>` +
        `<input type="number" min="1" max="5" value="${f.atributos[a] || 1}" data-atr="${a}">` +
        `<div class="bonus" data-bonus="${a}"></div>`;
      atrWrapperBind(block, a);
      atrWrap.appendChild(block);
    });
    updateAttrBonuses();
    updateStatSug();

    // Vida
    const s = Ficha.calcularSugestoes(f);
    // Garante campos derivados no objeto.
    if (typeof f.defesa !== "number") f.defesa = s.defesa;
    if (typeof f.iniciativa !== "number") f.iniciativa = s.iniciativa;

    $("#f-pv").value = f.vida.pv;
    $("#f-pvMax").textContent = f.vida.pvMax;
    $("#f-san").value = f.vida.san;
    $("#f-sanMax").textContent = f.vida.sanMax;
    $("#f-pe").value = f.vida.pe;
    $("#f-peMax").textContent = f.vida.peMax;
    $("#f-defesa").value = f.defesa;
    $("#f-iniciativa").value = f.iniciativa;
    $("#f-desloc").value = f.vida.deslocamento || 9;

    // Perícias
    renderPericias();

    // Rituais
    renderRituais();

    // Inventário
    renderInventario();

    // Anotações
    $("#f-anotacoes").value = f.anotacoes || "";
  }

  function atrWrapperBind(block, a) {
    const input = block.querySelector("input");
    input.addEventListener("input", () => {
      let v = parseInt(input.value, 10);
      if (isNaN(v)) v = 1;
      v = Math.max(1, Math.min(5, v));
      state.current.atributos[a] = v;
      updateAttrBonuses();
      updateStatSug();
      renderPericias(); // atualiza totais que dependem de atributos
      scheduleAutosave();
    });
  }

  function updateAttrBonuses() {
    Ficha.ATRIBUTOS.forEach((a) => {
      const el = document.querySelector(`[data-bonus="${a}"]`);
      if (el) {
        const b = Ficha.bonus(state.current.atributos[a]);
        el.textContent = (b >= 0 ? "+" : "") + b;
      }
    });
  }

  function updateStatSug() {
    const s = Ficha.calcularSugestoes(state.current);
    $("#f-defesa-sug").textContent = "sugerido: " + s.defesa;
    $("#f-iniciativa-sug").textContent = "sugerido: " + s.iniciativa;
  }

  function renderPericias() {
    const body = $("#pericias-body");
    body.innerHTML = "";
    state.current.pericias.forEach((p, i) => {
      const tr = document.createElement("tr");
      const b = Ficha.bonus(state.current.atributos[p.atr]);
      const total = b + (parseInt(p.bonus, 10) || 0);
      tr.innerHTML =
        `<td>${p.nome}</td>` +
        `<td>${p.atr}</td>` +
        `<td style="text-align:center;"><input type="checkbox" ${p.treinada ? "checked" : ""} data-per="${i}" data-field="treinada"></td>` +
        `<td><input type="number" value="${p.bonus || 0}" data-per="${i}" data-field="bonus" style="width:60px;"></td>` +
        `<td><b>${total >= 0 ? "+" : ""}${total}</b></td>`;
      body.appendChild(tr);
    });
    bindPericias();
  }

  function bindPericias() {
    $$("#pericias-body [data-per]").forEach((el) => {
      el.addEventListener("input", () => {
        const i = parseInt(el.dataset.per, 10);
        const field = el.dataset.field;
        if (field === "treinada") state.current.pericias[i].treinada = el.checked;
        else state.current.pericias[i][field] = parseInt(el.value, 10) || 0;
        // atualiza coluna total
        const b = Ficha.bonus(state.current.atributos[state.current.pericias[i].atr]);
        const total = b + (parseInt(state.current.pericias[i].bonus, 10) || 0);
        el.closest("tr").querySelector("td:last-child").innerHTML = `<b>${total >= 0 ? "+" : ""}${total}</b>`;
        scheduleAutosave();
      });
    });
  }

  function renderRituais() {
    const body = $("#rituais-body");
    body.innerHTML = "";
    state.current.rituais.forEach((r, i) => {
      const tr = document.createElement("tr");
      tr.innerHTML =
        `<td><input value="${escapeHtml(r.nome || "")}" data-rit="${i}" data-field="nome"></td>` +
        `<td><select data-rit="${i}" data-field="elemento">${Ficha.ELEMENTOS.map((e) => `<option ${e === r.elemento ? "selected" : ""}>${e}</option>`).join("")}</select></td>` +
        `<td><select data-rit="${i}" data-field="circulo">${Ficha.CIRCULOS.map((c) => `<option ${c === r.circulo ? "selected" : ""}>${c}</option>`).join("")}</select></td>` +
        `<td><input value="${escapeHtml(r.execucao || "")}" data-rit="${i}" data-field="execucao" placeholder="Ação"></td>` +
        `<td><input value="${escapeHtml(r.alcance || "")}" data-rit="${i}" data-field="alcance"></td>` +
        `<td><input value="${escapeHtml(r.duracao || "")}" data-rit="${i}" data-field="duracao"></td>` +
        `<td><input value="${escapeHtml(r.alvo || "")}" data-rit="${i}" data-field="alvo"></td>` +
        `<td class="col-actions"><button class="btn small danger" data-rit-del="${i}">✕</button></td>`;
      body.appendChild(tr);
    });
    bindRituais();
  }

  function bindRituais() {
    $$("#rituais-body [data-rit]").forEach((el) => {
      el.addEventListener("input", () => {
        const i = parseInt(el.dataset.rit, 10);
        state.current.rituais[i][el.dataset.field] = el.value;
        scheduleAutosave();
      });
    });
    $$("#rituais-body [data-rit-del]").forEach((el) => {
      el.addEventListener("click", () => {
        const i = parseInt(el.dataset.ritDel, 10);
        state.current.rituais.splice(i, 1);
        renderRituais();
        scheduleAutosave();
      });
    });
  }

  function addRitual() {
    state.current.rituais.push({ nome: "", elemento: "Conhecimento", circulo: "1º", execucao: "", alcance: "", duracao: "", alvo: "" });
    renderRituais();
    scheduleAutosave();
  }

  function renderInventario() {
    const body = $("#inventario-body");
    body.innerHTML = "";
    state.current.inventario.forEach((it, i) => {
      const tr = document.createElement("tr");
      tr.innerHTML =
        `<td><input value="${escapeHtml(it.nome || "")}" data-inv="${i}" data-field="nome" placeholder="Item"></td>` +
        `<td><input type="number" min="0" value="${it.qtd || 1}" data-inv="${i}" data-field="qtd" style="width:60px;"></td>` +
        `<td><input value="${escapeHtml(it.desc || "")}" data-inv="${i}" data-field="desc" placeholder="Descrição"></td>` +
        `<td class="col-actions"><button class="btn small danger" data-inv-del="${i}">✕</button></td>`;
      body.appendChild(tr);
    });
    bindInventario();
  }

  function bindInventario() {
    $$("#inventario-body [data-inv]").forEach((el) => {
      el.addEventListener("input", () => {
        const i = parseInt(el.dataset.inv, 10);
        const field = el.dataset.field;
        state.current.inventario[i][field === "desc" ? "desc" : field] = el.value;
        scheduleAutosave();
      });
    });
    $$("#inventario-body [data-inv-del]").forEach((el) => {
      el.addEventListener("click", () => {
        const i = parseInt(el.dataset.invDel, 10);
        state.current.inventario.splice(i, 1);
        renderInventario();
        scheduleAutosave();
      });
    });
  }

  function addItem() {
    state.current.inventario.push({ nome: "", qtd: 1, desc: "" });
    renderInventario();
    scheduleAutosave();
  }

  function autoFillStats() {
    const f = state.current;
    const s = Ficha.calcularSugestoes(f);
    f.vida.pvMax = s.pvMax; f.vida.pv = s.pvMax;
    f.vida.sanMax = s.sanMax; f.vida.san = s.sanMax;
    f.vida.peMax = s.peMax; f.vida.pe = s.peMax;
    f.defesa = s.defesa;
    f.iniciativa = s.iniciativa;
    renderEditor();
    scheduleAutosave();
    toast("Valores sugeridos preenchidos");
  }

  /* ---------------- Binds globais ---------------- */

  function bindGlobal() {
    $("#new-ficha").addEventListener("click", newFicha);
    $("#btn-save").addEventListener("click", () => saveCurrent(true));
    $("#btn-delete").addEventListener("click", () => state.current && deleteFicha(state.current.id));
    $("#btn-duplicate").addEventListener("click", () => state.current && duplicateFicha(state.current.id));
    $("#btn-download").addEventListener("click", downloadCurrent);
    $("#btn-add-ritual").addEventListener("click", addRitual);
    $("#btn-add-item").addEventListener("click", addItem);
    $("#btn-auto-stats").addEventListener("click", autoFillStats);

    // Campos simples -> state.current
    const map = {
      "#f-nome": "nome", "#f-jogador": "jogador", "#f-origem": "origem",
      "#f-trilha": "trilha", "#f-anotacoes": "anotacoes"
    };
    Object.keys(map).forEach((sel) => {
      $(sel).addEventListener("input", () => {
        state.current[map[sel]] = $(sel).value;
        scheduleAutosave();
      });
    });
    $("#f-classe").addEventListener("change", () => { state.current.classe = $("#f-classe").value; scheduleAutosave(); });
    $("#f-nex").addEventListener("input", () => {
      state.current.nex = parseInt($("#f-nex").value, 10) || 0;
      $("#f-patente").textContent = Ficha.patente(state.current.nex);
      scheduleAutosave();
    });

    // Vida
    $("#f-pv").addEventListener("input", () => { state.current.vida.pv = parseInt($("#f-pv").value, 10) || 0; scheduleAutosave(); });
    $("#f-san").addEventListener("input", () => { state.current.vida.san = parseInt($("#f-san").value, 10) || 0; scheduleAutosave(); });
    $("#f-pe").addEventListener("input", () => { state.current.vida.pe = parseInt($("#f-pe").value, 10) || 0; scheduleAutosave(); });
    $("#f-defesa").addEventListener("input", () => { state.current.defesa = parseInt($("#f-defesa").value, 10) || 0; scheduleAutosave(); });
    $("#f-iniciativa").addEventListener("input", () => { state.current.iniciativa = parseInt($("#f-iniciativa").value, 10) || 0; scheduleAutosave(); });
    $("#f-desloc").addEventListener("input", () => { state.current.vida.deslocamento = parseInt($("#f-desloc").value, 10) || 0; scheduleAutosave(); });
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ---------------- Boot ---------------- */
  document.addEventListener("DOMContentLoaded", async () => {
    bindGlobal();
    await initAuth();
    loadFichas();
    showEditorEmpty();
  });
})();
