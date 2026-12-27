# Ficha Ordem Paranormal 5.8 — Agentes: Sobrevivendo ao Horror

Ficha de personagem para Ordem Paranormal, em um único arquivo HTML.

## Como usar

Não precisa de instalação. Basta abrir `index.html` em um servidor local
(o login do Google não funciona abrindo o arquivo direto do disco):

```bash
python3 -m http.server 8080
```

Depois abra `http://localhost:8080`.

## Login com Google e fichas por conta

Clique em **Entrar com Google** no topo da tela inicial. Depois de entrar:

- As fichas são salvas no **Google Drive da sua conta**, numa pasta oculta que só este app acessa.
  Elas aparecem em qualquer computador onde você entrar com a mesma conta.
- Fichas criadas antes do login, neste navegador, são enviadas para a conta.
- Ao reabrir a página, a conta é reconectada automaticamente.
- **Sair** remove as fichas deste navegador. Elas continuam salvas na conta.
- Se trocar de conta, as fichas da conta anterior não aparecem para a nova.

Sem login, o app funciona normalmente e salva as fichas só neste navegador.

### Configuração (uma vez, no Google Cloud)

O `Client ID` já está em `assets/js/drive-sync.js`. Para que o login funcione
no seu endereço, faça o seguinte no [Google Cloud Console](https://console.cloud.google.com/):

1. **Ative a Google Drive API** no projeto: *APIs e serviços → Biblioteca → Google Drive API → Ativar*.
2. Em *APIs e serviços → Credenciais*, abra o cliente OAuth (tipo *Aplicativo da Web*) e confira
   que a origem onde você abre o app está em **Origens JavaScript autorizadas**, por exemplo:
   - `http://localhost:8080`
   - o endereço do seu site, se publicar (ex.: `https://seu-usuario.github.io`).
   A origem precisa bater exatamente (esquema, domínio e porta).
3. Em *Público-alvo* (tela de consentimento), enquanto o app estiver em modo *Teste*,
   adicione os e-mails Gmail que vão usar o app em **Usuários de teste**.

O escopo usado é `drive.appdata`, que só acessa a pasta oculta do próprio app.

## Arquivos

- `index.html` — a ficha completa (interface, regras e cálculos).
- `assets/js/drive-sync.js` — login com Google e sincronização das fichas com o Drive.
- `tests/drive-sync.test.js` — testes da sincronização, com um Google Drive simulado.

## Testes

```bash
node --test tests/drive-sync.test.js
```

Os testes não usam sua conta Google. Eles simulam o Drive e cobrem: envio no login,
alterações e exclusões, download em outro computador, conflito entre versões,
troca de conta e reconexão automática.

## Limitações conhecidas

- As fichas ficam guardadas também no navegador (cópia de trabalho). Se você editar sem
  internet, as alterações são enviadas assim que a conexão voltar.
- As anotações de **ameaças** (`ficha-ameacas-v1`) continuam só no navegador. Elas não são sincronizadas.
- Não testei o login com uma conta Google real neste ambiente. Confirme no primeiro uso.
