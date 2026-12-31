# Contas Nexus — Google Sheets, sem Supabase
A aba privada Cadastros (A:L) é a base de contas local. O servidor grava ID, nome, e-mail, verificação, datas, consentimento, método, status, hash scrypt com salt único e ID Google. A senha legível nunca é gravada. O login compara o hash no servidor; sessão local HttpOnly dura 12 horas ou até reiniciar. Google OAuth usa estado, nonce, PKCE e token verificado pelo SDK oficial; uma conta de senha pode vincular Google após entrar com sua senha. Nenhuma senha Google é solicitada. Cadastro por senha funciona sem confirmação de e-mail e é marcado como não verificado; recuperação por e-mail não existe nesta versão. Não há autorização da biblioteca local ou publicação comercial; servidor local apenas.
 
## Ativação sem Supabase
1. Em um projeto Google Cloud, habilite **Google Sheets API** e **Google Drive API**. Crie uma conta de serviço dedicada sem papéis do projeto (somente para acessar a planilha), crie a credencial JSON e salve fora do repositório. Dê permissão de editor apenas a essa conta de serviço na planilha privada, mantendo acesso geral restrito. Não compartilhe o JSON ou chaves no chat.
2. Copie .env.example para .env e configure NEXUS_DIRECTORY_SHEET_ID, NEXUS_DIRECTORY_SERVICE_EMAIL e GOOGLE_APPLICATION_CREDENTIALS (caminho absoluto do JSON). Ative NEXUS_AUTH_ENABLED=true. O SDK verifica permissões antes de ler/escrever. Instale os pacotes com npm.cmd ci --prefix auth; reinicie apenas Nexus com START-NEXUS-MUSIC.bat.
3. Google OAuth opcional: crie um cliente OAuth do tipo Web Application em Google Cloud, adicione redirect URI exato http://127.0.0.1:8787/auth/google/callback e configure os test users/consentimento conforme o modo de teste. Configure NEXUS_GOOGLE_CLIENT_ID e NEXUS_GOOGLE_CLIENT_SECRET no .env privado. Use o estúdio em http://127.0.0.1:8787, não localhost. Não exponha o servidor originalmente local na Internet.
 
Serviço de instância única. Não editar/ordenar/inserir linhas na aba simultaneamente ao servidor; máximo 10 mil linhas. A lista de permissões deve conter apenas proprietário e conta de serviço editora. Os estados de sessão e limites de tentativa são voláteis, e a integração requer internet. Esta é uma prévia local; e-mail verificado, recuperação, proteção anti-abuso persistente e armazenamento multiusuário precisam ser resolvidos antes de disponibilização pública. Nenhum serviço pago foi provisionado.
 
## Testes
node --test auth/tests/accounts.test.mjs
node --test tests/local-smoke.test.mjs
npm.cmd run build --prefix web
Testes com dados e diretório sintéticos, sem escrita real de usuários ou autenticação Google real até fornecer credenciais.
