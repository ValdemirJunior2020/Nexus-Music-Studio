# Contas Nexus — Google Apps Script
O servidor Nexus usa exclusivamente o Web App Apps Script implantado pelo proprietário. A aba Nexus_Users da planilha permanece privada. Os endpoints locais /auth/signup, /auth/login, /auth/session e /auth/logout enviam register/login/validate/logout ao Apps Script via HTTPS; o token remoto fica somente na memória do processo Node e o navegador recebe cookie local HttpOnly de seis horas. A resposta ContentService é obtida por GET no domínio Google autorizado; não são reenviadas credenciais. Sessão expirada, usuário suspenso ou indisponibilidade do script não concede acesso. O cadastro é separado do estúdio privado. Google OAuth, verificação de e-mail e recuperação de senha não existem no script atual e não são simulados.

## Ativação
Use Node.js 22+ (24 recomendado), instale e compile web com npm.cmd ci --prefix web e npm.cmd run build --prefix web. Configure NEXUS_AUTH_ENABLED=true e NEXUS_APPS_SCRIPT_URL com o URL HTTPS terminado em /exec do Web App (não commit no GitHub). O launcher carrega .env se existir, ou variáveis de ambiente. Encerre apenas a janela do processo Nexus Music Studio e reinicie START-NEXUS-MUSIC.bat. ACE/Ollama, biblioteca e outros programas permanecem separados.
 
## Limites
A versão atual do Code.gs usa hash HMAC com salt e segredo, sem derivação de senha lenta; limites de tentativas e sessões são voláteis no cache Google. Adequado somente para teste local com dados sintéticos, não para lançamento público. Nunca exponha studio.mjs via túnel ou porta pública. Não há recuperação por e-mail, nem acesso público à biblioteca. Não reutilize senhas reais durante o teste. Não há dependência ou assinatura paga adicional.
 
## Testes
node --test auth/tests/accounts.test.mjs
node --test tests/local-smoke.test.mjs
npm.cmd run test:ui --prefix web
Testes do contrato em memória; não criam contas na planilha real. Verificação HTTP de status e token inválido pode ser feita sem alterar dados.
