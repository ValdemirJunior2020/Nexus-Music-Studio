# NEXUS MUSIC STUDIO — Fase 01: auditoria e ponto de recuperação
Data: 2026-12-30

## Base verificada
- Repositório oficial: ValdemirJunior2020/Nexus-Music-Studio; branch principal: main.
- Commit auditado: `c48b770f8b00e1eebab658c9a02398693ad8846a`.
- Ponto de recuperação remoto: `checkpoint/pre-commercial-20261230`.
- Desenvolvimento isolado: `dev/phase-01-audit`.
- O repositório estava público e continha apenas quatro arquivos rastreados: README.md, START-NEXUS-MUSIC.bat, index.html, studio.mjs.
- Nenhum arquivo de áudio, banco local ou arquivo de credenciais apareceu na árvore atual. Isso não é auditoria de todo o histórico. Tornar o repositório privado antes do beta público e revisar o histórico e licenças.
- A cópia de trabalho do Windows, alterações locais, serviços instalados, versões dos modelos e conteúdo da biblioteca privada não foram acessados. Validar localmente antes de qualquer atualização ou deploy.

## Inventário real do produto
| Componente | Evidência no código | Limite atual |
|---|---|---|
| Frontend | index.html, HTML/CSS/JavaScript nativos | Inglês, formulário e biblioteca local; não é React |
| Backend | studio.mjs, Node HTTP e módulos nativos | Escuta exclusivamente em 127.0.0.1:8787 |
| Motor | ACE Music V1 Flash por HTTP em 127.0.0.1:23765; identidade acemusic | Instalação e GPU externas ao repositório; execução real pendente |
| Letras | Ollama em 127.0.0.1:11434; modelo padrão qwen3:8b | Geração opcional de letras; não gera áudio |
| Geração | caption, lyrics, abc, language, BPM opcional | Gênero, voz e descrição influenciam caption; não afirmar controle determinístico |
| Duração | Parâmetro omitido, duração resolvida quando o motor retorna a informação | Duração automática; qualidade, seed, tom e compasso não confirmados |
| Exportação | Tentativas de exportação WAV, MP3 e FLAC do motor | Sucesso de cada formato depende do motor |
| Biblioteca | MUSIC_LIBRARY padrão Music Library; subpastas por gênero, título e execução | Privada; metadados JSON e Lyrics.txt exportados localmente |
| Inicialização | START-NEXUS-MUSIC.bat | Verifica Node, ACE, Python, Ollama e serviços locais; não é worker público |
| Arranjo/mixer | Não há integração no código atual | Sem suporte comprovado a stems, efeitos, áudio de referência ou multitrack |

### Endpoints do cliente local existente
| Método e rota | Finalidade |
|---|---|
| GET / | Interface HTML |
| GET /health | Consulta status do ACE/Ollama e informa biblioteca local |
| POST /lyrics | Letras via Ollama |
| POST /generate | Cria uma solicitação e inicia ACE |
| GET /library | Lê metadados da biblioteca |
| GET /jobs/:id | Estado da solicitação |
| GET /jobs/:id/:format | Entrega arquivo de exportação |
| POST /jobs/:id | Exclusão local com verificação de caminho e identidade |

### Endpoints consumidos do motor (uso observado, não testes de capacidade)
- GET /api/info e GET /api/identity
- POST /api/sessions, GET /api/sessions/:id e GET /api/sessions/:id/:format
- Ollama: GET /api/tags e POST /api/generate

## Mudanças implementadas nesta fase
- A reserva de uma geração passa a ocorrer antes de qualquer operação assíncrona de persistência. Se persistir falhar, a reserva é liberada. Isto protege somente este processo Node, não outros clientes do motor nem múltiplos processos.
- Regras de exclusão Git para segredos, bibliotecas pessoais e públicas, áudio, bancos, arquivos temporários, modelos e runtimes. Não removem arquivos já rastreados e não substituem revisão de staged changes.
- Exemplo de configuração local sem chaves ou tokens.
- Teste automatizado de regressão sem inferência de música, com biblioteca temporária isolada e endpoint de teste que recusa a identificação do motor. O ACE real e o Ollama não são utilizados para inferência.

### Testes executados
- Node.js 24.24.0 no ambiente de desenvolvimento.
- `node --check studio.mjs` e verificação de sintaxe do JavaScript do index.html: aprovados.
- Regras básicas de .gitignore verificadas com oito caminhos representativos; .env.example e arquivos-fonte não ignorados.
- `node --test tests/local-smoke.test.mjs`: 6/6 aprovados após correção.
- Antes da correção: 5/6; 12 solicitações concorrentes foram aceitas. Após: 1 aceita e 11 rejeitadas com HTTP 409.
- Não houve geração real de música, uso da GPU, inicialização do ACE, teste de binários Windows, alteração da biblioteca privada nem alteração de trading bots.
- O teste usa a porta 8787 e deve ser executado apenas em uma máquina de teste ou quando o estúdio estiver parado. Ele recusa executar se a porta estiver ocupada sem encerrar o processo existente.

## Bloqueios de segurança (não publicar o backend local)
1. Não conectar a porta 8787 ou 23765 ao túnel público. Host/origin local não são autenticação de cliente.
2. Criar APIs públicas e de worker separadas; autenticação JWT, RLS, autorização por ID e propriedade, limite de tamanho e abuso, e isolamento de processo/pasta.
3. O estado atual em memória não é uma fila persistente. Metadados antigos em andamento são marcados como interrompidos quando lidos. Implementar fila transacional, idempotência, lease e heartbeat antes de beta.
4. Separar exportação pública da biblioteca pessoal. Retenção de 72 horas deve negar acesso imediatamente; limpeza física acontece quando worker está online e nunca sai do diretório público.
5. O frontend atual pode recorrer ao Ollama mesmo em modo exato quando as letras estão vazias. O novo fluxo deve rejeitar letras exatas vazias e nunca reescrevê-las silenciosamente.
6. O limite local de uma geração não controla concorrência de letras, múltiplos processos, clients diretos nem pressão de recursos. Implementar Resource Guardian com medições e pausa de admissão, sem tocar em processos de trading.
7. O motor e o modelo externo exigem revisão da versão efetivamente instalada, compatibilidade AMD e licença para uso comercial. Não oferecer ainda direitos comerciais ou pagamentos.
8. Validar as políticas de retenção, consentimento e documentos jurídicos antes da beta. Não afirmar conformidade legal somente por implementar controles técnicos.

## Plano de implementação incremental
| Fase | Entrega verificável | Condição de avanço |
|---|---|---|
| 01 | Auditoria, checkpoint, proteção Git, teste de regressão local | Revisar estado Windows antes de atualizar main local |
| 02 | UI React/TypeScript em português, layout DAW original, modos rápido/profissional | Apenas controles comprovados, preservar cliente local |
| 03 | Supabase Auth, perfis, consentimento, roles e RLS | Testar isolamento e migrações no ambiente de desenvolvimento |
| 04 | Landing beta, conta e dashboard responsivos | Sem registros públicos até segurança estar pronta |
| 05 | Fila PostgreSQL FIFO, idempotência, lease e heartbeat | Testar reinício e reivindicação concorrente |
| 06 | Worker Windows separado, adaptador ACE, uma tarefa por worker | Confirmar engine instalado e execução de música real |
| 07 | Resource Guardian, cooldown, agenda, pausa, check de RAM e SSD | Validar AMD/temperatura/VRAM e impacto com trading em condições monitoradas |
| 08 | Armazenamento público isolado e autorização de streaming/download | Testar propriedade, Range, traversal e limites |
| 09 | Expiração UTC +72h e limpeza segura | Testar reinício, arquivos indisponíveis após vencimento, proteção privada |
| 10 | Admin Center com dados reais e ações privilegiadas | Testar autorização e trilha de auditoria |
| 11 | Netlify frontend e Render apenas API/metadados | Verificar limites atuais e obter autorização de deploy |
| 12 | Cloudflare Tunnel dedicado a mídia, Turnstile e hardening | Tunnel sem abrir motor ou apps privados |
| 13 | Integração e testes de carga e segurança controlada | Validar todos os critérios e plano de recuperação |
| 14 | Beta privada, limites conservadores, monitoramento | Aprovação do proprietário; nenhum pagamento habilitado |

## Restrições iniciais de produto
- Servidor local exclusivo para inferência e arquivos de áudio; nenhuma cópia intencional de áudio no cloud.
- Cloudflare apenas transporte protegido de mídia; sem R2, sem cache de áudio.
- 1 geração simultânea; 120 s cooldown; 8 GB livres RAM; 30 GB SSD livres; temperatura GPU proposta 80 C; 1 solicitação ativa/usuário; 3 por dia/usuário; fila máxima de 30. Limites propostos, ainda não medidos nem aplicados ao worker real.
- API pública stateless em Render; Supabase como fonte persistente de autenticação e metadados.
- Não publicar letras privadas, arquivos do cliente, modelos, bancos ou credenciais no GitHub.
- Sem gastos automáticos; infraestrutura e quotas serão verificadas antes de qualquer deploy.

## Recuperação e validação local
Não executar reset --hard, clean, force push nem trocar de branch com alterações locais não revisadas. Começar apenas com git status e git rev-parse HEAD no repositório Windows existente. Confirmar se os serviços locais já estão ativos, sem iniciá-los para o diagnóstico. Antes da integração, garantir backup separado da biblioteca privada e das alterações locais. O checkpoint remoto é uma cópia do código rastreado, não um backup dos arquivos pessoais ou da instalação ACE.
