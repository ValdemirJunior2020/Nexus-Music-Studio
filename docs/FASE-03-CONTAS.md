# Fase 03 — Cadastro, login e diretório administrativo (prévia local)
A interface Pearl agora inclui **Entrar** e **Criar conta**, com rotas /entrar, /cadastro, /conta, /esqueci-senha e /redefinir-senha. E-mail/senha, confirmação por e-mail, recuperação de senha, OAuth Google (quando habilitado), consentimento após verificação e saída de conta usam Supabase Auth com PKCE. O proprietário mantém um diretório privado no Google Sheets, não um banco de autenticação. Nenhuma senha, hash, token ou credencial é enviado à planilha. Não use o diretório para autorização.

## Execução e instalação
Node.js 22.9+ (recomendado 24 LTS). O estúdio continua local: http://127.0.0.1:8787. As páginas de conta não acessam a biblioteca privada, música, jobs ou geração; o login **não protege nem concede acesso** à API local do proprietário. NÃO publique studio.mjs ou seu arquivo de música via túnel/porta pública. Não há geração pública nem isolamento multiusuário nesta fase.

```powershell
npm.cmd ci --prefix web --no-audit --no-fund
npm.cmd run build --prefix web
npm.cmd ci --prefix auth --no-audit --no-fund
```

Sem configuração, a interface mostra a ativação pendente e os botões de conta não enviam dados. O motor local não precisa dos novos pacotes de backend com contas desativadas.

## Ativação (somente depois de autorização e configuração)
1. Crie um projeto **dedicado** Supabase Auth (não reutilize outros produtos). Mantenha e-mail/mensagem de confirmação obrigatório; desabilite login anônimo; configure política de senha mínima 12 caracteres, rate limit, proteção anti-abuso e SMTP. Antes de liberar cadastro, use provedor SMTP autorizado e teste entrega/recuperação. Para desenvolvimento configure Site URL e redirects exatos `http://127.0.0.1:8787/conta` e `http://127.0.0.1:8787/redefinir-senha`. PKCE requer o navegador que iniciou a operação. Para Google, configure o cliente OAuth na Google Cloud e o provedor Google em Auth; use o callback HTTPS exibido no painel Supabase. Não divulgue o secret OAuth.
2. No projeto Google Cloud, habilite Google Sheets API **e** Drive API. Crie uma conta de serviço dedicada à planilha (sem privilégios amplos no projeto) e uma credencial JSON privada, salve FORA do Git e do diretório web. Compartilhe apenas a planilha de cadastros com o e-mail da conta de serviço como editor; mantenha o acesso geral restrito e não publique na Web. A integração verifica a lista de permissões antes da leitura e antes da escrita, exige proprietário e editor de serviço específicos e falha se outras permissões estiverem presentes. A aba Cadastros contém 10 colunas com os cabeçalhos do código. Não editar, ordenar fisicamente, excluir ou inserir linhas nela durante a sincronização. Os registros são deduplicados por UUID de conta (uma instância local, até 10 mil linhas por aba; ampliar a grade/filtro antes de lotar, migrar para diretório transacional antes de escalar). Dados de perfil, como o nome, são autodeclarados; o e-mail é confirmado pelo provedor. Estado “Concluído” indica cadastro registrado, não que a conta ainda exista no provedor.
3. Copie .env.example para .env (somente no computador proprietário, nunca no Git). Preencha URL HTTPS e chave **publicável** Supabase `sb_publishable_...` (jamais secret/service-role), ID da planilha, e-mail e caminho absoluto da credencial, links HTTPS aprovados dos Termos/Privacidade e versão da política. Ative Google apenas após configurar o provedor. Ative `NEXUS_AUTH_ENABLED=true` somente depois de testar o projeto dedicado. Inicie `node --env-file=.env studio.mjs` ou o launcher atualizado; se o servidor já estiver rodando, encerre apenas o processo Nexus antes de reiniciar. Não copie credenciais para o chat nem para arquivos de frontend.
4. Teste conta de e-mail, confirmação, login, recuperação e Google em ambiente de teste com identidades autorizadas. Cadastro só é considerado concluído depois que o consentimento é aceito e o registro privado foi confirmado. A falha de planilha mantém o cadastro pendente; um retry atualiza a mesma conta. Consentimentos e última atividade são administrativos; exclusões e retenção precisam de um procedimento do proprietário. O serviço usa verificação remota de token e e-mail confirmado no servidor. Não confiar em metadata do cliente para autorização. Não há tabelas públicas novas. Uma futura API pública precisa de servidor separado HTTPS, controles de sessão, RLS, rate limiting/CAPTCHA, testes de isolamento, operações de privacidade e fila persistente.

## Testes
```powershell
node --test auth/tests/accounts.test.mjs
node --test tests/local-smoke.test.mjs
npm.cmd run test:ui --prefix web
```
Os testes usam dados sintéticos, motores fictícios e diretório em memória. Nenhuma conta real, envio de e-mail, login Google real ou escrita automatizada em planilha real foi executada sem credenciais. O build e testes não ativam o cadastro nem gastam créditos.
