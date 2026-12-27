/**
 * Configuração do app "Ficha Ordem Paranormal 5.8".
 *
 * Para ativar o login com o Gmail (Google), você precisa criar um
 * "OAuth 2.0 Client ID" do tipo Aplicativo Web em:
 *   https://console.cloud.google.com/apis/credentials
 *
 * Em "Origens JavaScript autorizadas" adicione a origem onde o app roda,
 * por exemplo:
 *   - http://localhost:8080   (servidor local de desenvolvimento)
 *   - https://SEU-DOMINIO.com (se publicar em um domínio)
 *
 * Em "URI de redirecionamento autorizados" não é necessário configurar
 * nada para o fluxo de "Google Identity Services" (popup).
 *
 * Cole o Client ID abaixo.
 */
window.FOP_CONFIG = {
  // Substitua pelo seu Google OAuth Client ID (Web).
  GOOGLE_CLIENT_ID: "162548577613-8kg7nsqmdfadjhad7alsf7bu1sdhg1lm.apps.googleusercontent.com"
};
