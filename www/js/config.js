/*
 * CONFIGURAÇÃO DO APP
 * --------------------------------------------------------------
 * Troque "env" para escolher qual servidor o app usa:
 *   'stage'      -> servidor de testes (local)
 *   'production' -> servidor online (lojas)
 *
 * IMPORTANTE para gerar o APK/IPA:
 *   - Use env: 'production' com um endereço HTTPS.
 *   - O endereço local (http://fabrica2/...) só funciona no navegador do seu PC;
 *     o celular não enxerga esse endereço e o Android bloqueia HTTP sem certificado.
 *
 * Em modo stage, tocar 5 vezes na versão (tela Conta) permite trocar o servidor
 * sem gerar o app de novo (fica salvo no aparelho).
 */
window.APP_CONFIG = {
  env: 'production', // servidor online (https://servidorseguro.cloud/gethotleads)

  environments: {
    stage: {
      label: 'Stage (local)',
      url: 'http://fabrica2/clonegetninjas/gethotleads/www'
    },
    production: {
      label: 'Produção',
      url: 'https://servidorseguro.cloud/gethotleads' // servidor online (sem barra no final)
    }
  },

  appName: 'GetHotLeads',
  version: '1.0.0'
};
