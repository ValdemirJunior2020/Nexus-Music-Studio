# NEXUS MUSIC STUDIO — Fase 02: estúdio local em português

## Entrega
Nova interface React/TypeScript em web/, compilada com Vite; paleta Pearl de alto contraste: área de trabalho clara, cabeçalho azul-marinho, gerador roxo, editor de letras verde-petróleo, player azul com timeline escura e biblioteca âmbar; organização em três painéis em tela larga. A interface consome as rotas reais do servidor local e mantém a antiga disponível em /classico. Não publica nenhuma porta nem cria serviços cloud.

- Modo rápido (padrão em celular) e profissional (padrão no desktop). Rótulos, campos e ações de tamanho ampliado, com hierarquia visual e cores independentes por área de trabalho.
- Gerador com título, gênero pesquisável, idioma, descrição, vozes, instrumental, BPM opcional no modo profissional e duração automática.
- Editor de letras com modo exato e assistente opcional Ollama. Letras exatas vazias são rejeitadas; o texto não é reescrito ou aparado na submissão ao ACE. Isso não garante desempenho de interpretação vocal do modelo.
- Reaproveita biblioteca existente, histórico local, formatos exportados disponíveis e remoção após confirmação.
- Transporte de áudio com tempo e duração reais, play/pause/stop, busca, silenciar, volume e download do arquivo real; análise de waveform opcional e limitada a 24 MB de arquivo para reduzir custo. Usa o primeiro canal real decodificado, não simula níveis.
- Acompanhamento do estado real da geração, sem porcentagens inventadas. Recupera uma geração ativa conhecida na biblioteca quando a página é reaberta. A fila durável em banco ainda não foi construída.
- Integração atual continua local: ACE em 127.0.0.1 e Ollama opcional. Após recompilar, reiniciar apenas o processo Node do estúdio para disponibilizar o novo build. O servidor local serve o build quando presente, e preserva o HTML clássico se ainda não houver build.

## Instalação local
Em Windows, na raiz do repositório:
```powershell
npm ci --prefix web --no-audit --no-fund
npm run build --prefix web
```
Use o START-NEXUS-MUSIC.bat existente quando o estúdio estiver parado. Se o estúdio Node estiver rodando, finalize-o normalmente pela janela específica dele, sem encerrar ACE/Ollama compartilhados ou trading; só faça isso sem geração ativa. Abra http://127.0.0.1:8787. Interface clássica: http://127.0.0.1:8787/classico.

Não é necessária instalação de navegador para executar o build. O Playwright é dependência de teste, sem download de navegador durante o npm ci.

## Verificação
- Compilação TypeScript e build Vite com dependências fixadas por package-lock.json.
- Auditoria npm incluindo dependências de desenvolvimento: sem vulnerabilidades conhecidas no relatório executado após atualizar o Vite. Isso não é garantia de segurança completa.
- Testes de regressão HTTP isolados: 7/7 aprovados com build e 7/7 sem build; `node --test tests/local-smoke.test.mjs` (executar apenas quando o estúdio estiver parado).
- Teste de UI isolado: 1/1 cenário de integração aprovado; `npm run test:ui --prefix web` depois de compilar; requer navegador Chromium instalado via Playwright ou caminho NEXUS_CHROMIUM definido. Não executar com o estúdio ativo. O teste cria apenas arquivo PCM silencioso de dois segundos e biblioteca temporária; usa um endpoint de teste que rejeita iniciar o motor. Não existe geração real de música no teste.
- Navegação, alternância de modo, rejeição de letra vazia, erros do motor, leitura, playback, stop, mute, waveform real, downloads, interface clássica e ausência de overflow horizontal em 1440px/390px.
- Interface verificada no Chromium de teste; validação da geração de música e hardware no computador do proprietário permanece pendente.

## Limites intencionais
Não há multitrack de stems, EQ/efeitos, separação instrumental, edição de áudio de referência, parâmetros determinísticos de tom/seed/duração, contas, autenticação, fila Supabase ou infraestrutura pública nesta fase. A interface exibe somente recursos que o cliente atual permite verificar. O player suporta PCM e formatos que o navegador consegue decodificar, conforme exportações disponíveis. Não introduz serviços simultâneos adicionais para o usuário final.

## Próximo passo
Validar a nova interface e o motor ACE existente no Windows; depois iniciar Fase 03 com Supabase Auth, perfis, papéis e RLS em ambiente de desenvolvimento. Não abrir registro público nem publicar o motor local.
