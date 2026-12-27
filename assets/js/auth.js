/**
 * auth.js — Login com o Google (Gmail) usando Google Identity Services.
 *
 * O fluxo usa o "Credential Manager" do Google (google.accounts.id),
 * que devolve um JWT (id_token) contendo os dados do usuário. Nós
 * decodificamos o payload para obter um identificador estável (sub),
 * e-mail, nome e foto. Esse `sub` é usado para separar as fichas
 * por conta (veja store.js).
 */
(function (global) {
  "use strict";

  const SESSION_KEY = "fop5:session";
  const GIS_SCRIPT = "https://accounts.google.com/gsi/client";

  let clientId = null;
  let onSignIn = null;
  let onSignOut = null;
  let initialized = false;

  /** Decodifica o payload (base64url) de um JWT sem dependências. */
  function decodeJwtPayload(token) {
    try {
      const parts = token.split(".");
      if (parts.length < 2) return null;
      let payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      // padding
      while (payload.length % 4) payload += "=";
      const json = decodeURIComponent(
        atob(payload)
          .split("")
          .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
          .join("")
      );
      return JSON.parse(json);
    } catch (e) {
      console.warn("Falha ao decodificar JWT:", e);
      return null;
    }
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setSession(profile) {
    if (profile) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(profile));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }

  function handleCredentialResponse(response) {
    const payload = decodeJwtPayload(response.credential);
    if (!payload || !payload.sub) {
      console.error("Login falhou: payload inválido.");
      return;
    }
    const profile = {
      sub: payload.sub,
      email: payload.email || "",
      name: payload.name || (payload.email ? payload.email.split("@")[0] : "Usuário"),
      picture: payload.picture || "",
      givenName: payload.given_name || "",
      emailVerified: !!payload.email_verified
    };
    setSession(profile);
    if (onSignIn) onSignIn(profile);
  }

  function loadGisScript() {
    return new Promise((resolve, reject) => {
      if (document.getElementById("gis-client")) {
        resolve();
        return;
      }
      const s = document.createElement("script");
      s.id = "gis-client";
      s.src = GIS_SCRIPT;
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Não foi possível carregar o Google Identity Services."));
      document.head.appendChild(s);
    });
  }

  async function init(opts) {
    clientId = (opts && opts.clientId) || (global.FOP_CONFIG && global.FOP_CONFIG.GOOGLE_CLIENT_ID);
    onSignIn = (opts && opts.onSignIn) || null;
    onSignOut = (opts && opts.onSignOut) || null;

    if (!clientId || clientId.indexOf("COLE_SEU") === 0) {
      // Client ID não configurado: o app ainda funciona no modo "dispositivo".
      initialized = true;
      return { configured: false };
    }

    await loadGisScript();

    global.google.accounts.id.initialize({
      client_id: clientId,
      callback: handleCredentialResponse,
      auto_select: false,
      cancel_on_tap_outside: true
    });

    initialized = true;
    return { configured: true };
  }

  function renderButton(element, options) {
    if (!initialized || !global.google || !global.google.accounts) return false;
    if (!element) return false;
    global.google.accounts.id.renderButton(element, Object.assign({
      theme: "outline",
      size: "large",
      type: "standard",
      text: "signin_with",
      shape: "rectangular",
      logo_alignment: "left"
    }, options || {}));
    return true;
  }

  function prompt() {
    if (global.google && global.google.accounts && global.google.accounts.id) {
      global.google.accounts.id.prompt();
    }
  }

  function signOut() {
    setSession(null);
    if (global.google && global.google.accounts && global.google.accounts.id) {
      try {
        global.google.accounts.id.disableAutoSelect();
      } catch (e) { /* noop */ }
    }
    if (onSignOut) onSignOut();
  }

  global.Auth = {
    init,
    renderButton,
    prompt,
    signOut,
    getSession,
    isConfigured: () => clientId && clientId.indexOf("COLE_SEU") !== 0,
    decodeJwtPayload
  };
})(window);
