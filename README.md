# Nexus Music Studio

A local, personal-use song generator powered by ACE Music V1 Flash. Generates real vocals and instrumentation, not synthetic demo tones. The studio is a separate Node.js web interface to your locally installed engine.

## Windows setup (AMD RX 9060 XT)
1. Install Node.js 22 or newer.
2. Install ACE Music from https://github.com/ACE-Music/ACE-Music-V1-Flash/releases . Follow the AMD Windows instructions at https://github.com/ACE-Music/ACE-Music-V1-Flash/blob/main/docs/INSTALL.md#amd-gpu-on-windows . The standard automatic GPU setup does not install ROCm on Windows. Prepare the supported Python/ROCm environment, download the models and start the service as documented. Keep the service on 127.0.0.1:23765.
3. Run `node studio.mjs` in this repository. Open http://127.0.0.1:8787 .
4. For automatic original lyrics, optionally run Ollama locally with `ollama pull qwen3:8b`. Manual lyrics and instrumentals do not require Ollama.

Song duration is automatic: Nexus omits the duration parameter so ACE Music can plan the length. Generation is complete when ACE reports completion and audio exports finish. The Delete Song button permanently removes only the selected Nexus export folder after confirmation; the original ACE session remains available. Free local inference after model installation; no paid API, account or credits. Allow at least 13 GB for model files plus environment and output space. Avoid other GPU-heavy workloads during generation.

The engine is installed separately, not included in this repository. Model weights are governed by the upstream community license; review it before commercial use or redistribution. This is a personal local client, not a hosted music generation service. No assertion of Suno-equivalent audio quality is made. GPU inference has not been tested on the owner's PC.

API reference: https://github.com/ACE-Music/ACE-Music-V1-Flash/blob/main/docs/API.md

## Commercial platform preparation

The existing server is **local-only**. Do not expose port 8787 or the ACE/Ollama ports through a public tunnel. A separate authenticated public worker, queue, storage root, and download service will be required.

See [Fase 01 — Auditoria e roadmap](docs/FASE-01-AUDITORIA.md) for the verified inventory, limitations, recovery checkpoint, and staged plan.

For the isolated local regression suite, run `node --test tests/local-smoke.test.mjs` with the local studio stopped. The suite uses a temporary library and a deliberately rejecting test endpoint; it does not generate music or load models. It will refuse to start if the studio port is already occupied.

## Novo estúdio React (Fase 02)

Compile a interface profissional em português com `npm ci --prefix web` e `npm run build --prefix web`. O servidor Node existente exibe a interface compilada em http://127.0.0.1:8787; a versão clássica continua disponível em /classico. Sem build, o servidor mantém a interface anterior. Consulte [Fase 02 — Estúdio local](docs/FASE-02-ESTUDIO.md) para configuração, testes e limitações.
