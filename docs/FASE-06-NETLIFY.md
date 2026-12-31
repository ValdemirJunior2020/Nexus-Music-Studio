# Nexus Music Studio — beta pública separada
O build local `npm run build --prefix web` continua usando /studio/ e studio.mjs. O build público `npm run build:public --prefix web` gera somente web/public-dist, com página inicial, editor de rascunhos, campos de cadastro/login desativados, e rotas estáticas específicas. A interface pública nunca chama o ACE, Ollama, /library, /jobs, /generate ou /lyrics. Nenhum arquivo de música local, senha, endpoint Apps Script ou credencial entra no build público.
 
A preparação de músicas está disponível no navegador, com salvamento local e exportação de texto. O áudio, cadastro e login públicos não estão ativos; o Apps Script original permanece destinado a beta local. A próxima etapa para contas públicas é um gateway com autenticação servidor-a-servidor, derivação lenta de senha, proteção persistente contra abuso, verificação de e-mail e recuperação. A próxima etapa para áudio real é uma fila separada e worker local que só faz conexão de saída, com limites e acesso por usuário, sem publicar a biblioteca privada. Nunca encaminhe tráfego público à porta local 8787/23765/11434. 
 
## Publicação
netlify.toml com build e pasta web/public-dist. Não vincular a um projeto de outros produtos. Nenhum upgrade de plano solicitado. No Netlify, usar apenas o projeto Nexus Music Studio. A publicação manual não vincula a produção a um branch automaticamente.
 
## Testes
npm ci --prefix web --no-audit --no-fund
npm run build:public --prefix web
npm run build --prefix web
node --test tests/local-smoke.test.mjs
