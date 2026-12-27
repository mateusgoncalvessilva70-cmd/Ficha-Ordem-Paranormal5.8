# Ficha Ordem Paranormal 5.8

Aplicativo web de ficha de personagem para **Ordem Paranormal**, com **login pelo Gmail (Google)**
para que as fichas sejam salvas **por conta** em vez de apenas por dispositivo.

## Funcionalidades
- Login com o Gmail via Google Identity Services.
- Fichas salvas por conta (`sub` do Google) — cada jogador vê só as suas.
- Modo "dispositivo" (sem login) continua disponível, isolado da conta.
- Criação, edição, duplicação, exclusão e exportação (JSON) de fichas.
- Cálculos automáticos: bônus de atributos, Defesa, Iniciativa, PV/PE/Sanidade sugeridos.
- Perícias, rituais e inventário.

## Como rodar
É um app estático (HTML/JS/CSS), sem build. Basta servir a pasta:

```bash
python3 -m http.server 8080
# abra http://localhost:8080
```

## Ativar o login com Gmail
1. Acesse <https://console.cloud.google.com/apis/credentials>.
2. Crie um **OAuth 2.0 Client ID** do tipo **Aplicativo Web**.
3. Em *Origens JavaScript autorizadas* adicione `http://localhost:8080` (e seu domínio, se publicar).
4. Cole o Client ID em `assets/js/config.js` (`GOOGLE_CLIENT_ID`).
5. Recarregue a página — o botão "Entrar com Google" aparece.

Enquanto não configurar, o app funciona no modo dispositivo; ao fazer login, as fichas
já salvas neste navegador são movidas para a conta.

## Estrutura
```
index.html
assets/
  css/styles.css
  js/config.js   (Client ID do Google)
  js/auth.js     (login Google)
  js/store.js    (persistência por conta)
  js/ficha.js    (modelo e cálculos)
  js/app.js      (interface)
```
