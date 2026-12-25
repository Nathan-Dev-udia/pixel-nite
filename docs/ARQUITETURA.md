# Arquitetura — Pixelnite

Guia técnico resumindo os componentes, fluxos de dados, integrações externas e pipeline de build/release do Pixelnite (`v1.0.9`).

## 1. Visão Geral

O Pixelnite é dividido em 3 camadas:

1. **Host Desktop (Go 1.23+ / Wails v2.11 / WebView2):** gerencia persistência local, execução de jogos, supervisão do sidecar de controles, integrações de lojas, streaming local de vídeos de abertura e atualizações automáticas.
2. **Frontend (React 18 / TypeScript / Vite 3):** interface responsiva e 100% navegável por controle com 4 temas (`pixelnite`, `ps5`, `ps4`, `xbox`), overlays modais gerenciados por `navHandlerRef`, player de trailers `hls.js` e prompts SVG dinâmicos por dispositivo.
3. **Sidecar de Controles (`sidecar/Pixelnite.InputBridge`, C# `.NET 10`):** lê controles **DualShock 4** via **HidSharp**, emula controles virtuais **Xbox 360** via **ViGEm.Client** (ViGEmBus), monitora **XInput** nativo sem re-emulação, aplica deadzone/lightbar e envia eventos normalizados em JSON para o processo Go.

---

## 2. Mapa de Pacotes Backend (`internal/`)

| Pacote | Arquivos principais | Responsabilidade |
| --- | --- | --- |
| `captures` | `capture_windows.go`, `store.go` | Captura de tela no Windows e persistência de metadados/imagens em `captures/`. |
| `deals` | `deals.go` | Busca e comparação de preços (Steam BR, Nuuvem BR, CheapShark), filtros de categoria, capas com hash CDN, mídia/trailers HLS e avaliações da Steam (`all` / `positive` / `negative`). |
| `inputbridge` | `bridge.go` | Inicialização e supervisão do sidecar `Pixelnite.InputBridge`, status do driver ViGEmBus e instalador 1-clique. |
| `launcher` | `launcher.go`, `window_windows.go` | Execução de jogos `.exe` e URIs de lojas, gerenciamento de foco de janela, cronômetro de horas ao vivo e Modo Jogo de baixo consumo. |
| `library` | `library.go` | CRUD e persistência dos jogos em `library.json`. |
| `metadata` | `steam.go` | Busca automática/manual de título, sinopse, gêneros, capas e banners PT-BR via Steam e leitura local de troféus (`Goldberg`, `GSE Saves`, `RUNE`, `CODEX`, `OnlineFix`). |
| `scanner` | `scanner.go` | Scanner opcional de pastas locais com filtros heurísticos para ignorar instaladores/utilitários e sugerir o executável principal. |
| `settings` | `settings.go` | Persistência de preferências do usuário (`settings.json`), incluindo tema, vídeo de abertura por tema, configurações de controle e tela cheia inicial. |
| `steam` | `api.go`, `auth.go`, `local.go`, `types.go` | Autenticação/configuração Steam, importação de biblioteca, conquistas e horas jogadas combinando Web API e arquivos locais. |
| `stores` | `stores.go`, `epic.go`, `gog.go`, `xbox.go`, `ubisoft.go`, `ea.go`, `types.go` | Detecção e importação de jogos instalados nas principais lojas do Windows. |
| `updater` | `updater.go` | Consulta à API do GitHub Releases, download de assets e aplicação de atualização in-place (`ApplyZipUpdate`). |
| `winproc` | `winproc_windows.go`, `winproc_other.go` | Criação de subprocessos no Windows sem abrir janelas extras de `cmd.exe`. |
| `wishlist` | `wishlist.go` | Persistência da Lista de Desejos, checagem periódica de quedas de preço e emissão de notificações de promoção. |

---

## 3. Persistência de Dados

Os arquivos do usuário são armazenados no diretório retornado por `os.UserConfigDir()` + `pixelnite` (no Windows: **`%AppData%\pixelnite\`**):

- `library.json` — lista de jogos, capas/banners, horas jogadas, troféus e preferências por jogo.
- `settings.json` — tema ativo, vídeos de abertura por tema, tela cheia na inicialização, credenciais/configurações de lojas e ajustes de controle (LED, deadzone, inversões).
- `wishlist.json` — jogos acompanhados, snapshot de preços e estado de notificações de promoção.
- `captures/` — imagens e metadados da galeria de capturas.

Como esses dados ficam fora da pasta de instalação do executável, atualizar via GitHub Releases ou reinstalar o app pelo NSIS preserva todas as configurações e a biblioteca do usuário.

---

## 4. Pipeline de Controle & Modo Jogo

1. `Pixelnite.InputBridge` lê inputs HID (DS4) e XInput, normaliza navegação (`left`, `right`, `up`, `down`, `confirm`, `back`, `prev_tab`, `next_tab`, `quick_menu`, etc.), detecta toque curto vs. segurar no botão `Home`/`PS` e emite eventos estruturados ao backend Go.
2. `internal/inputbridge` encaminha os eventos ao frontend através de `runtime.EventsEmit`.
3. Em `frontend/src/App.tsx`, os overlays ativos interceptam os comandos por meio de `navHandlerRef` (Loja em tela cheia, Configurações, Central de Notificações, Menu Rápido, Modais), evitando vazamento de inputs para a tela de fundo.
4. Enquanto um jogo está em execução:
   - O **Modo Jogo** reduz o processamento em segundo plano do launcher para preservar CPU/GPU do jogo.
   - Toque curto em `Home`/`PS` traz/oculta a janela do Pixelnite (`launcher/window_windows.go`).
   - Segurar `Home`/`PS` abre o **Menu Rápido** para trocar controle, tema ou retornar ao jogo.

---

## 5. Integrações Externas da Loja (`internal/deals`)

| Fonte | Endpoint / Método | Dados obtidos |
| --- | --- | --- |
| Steam `IStoreBrowseService` | `api.steampowered.com/IStoreBrowseService/GetItems/v1/` | URLs de assets com hash CDN (`main_capsule`, `library_capsule_2x`, `library_hero`) e resumo oficial de avaliações (global e PT-BR). |
| Steam Store | `featuredcategories`, `storesearch`, `appdetails`, busca por tags/gêneros | Destaques, promoções, preços em BRL oficial, sinopse PT-BR, capturas HD e trailers (`hls_h264`, `mp4`, `webm`). |
| Steam Community Reviews | `/app/<id>/homecontent/`, `/positivereviews/homecontent/`, `/negativereviews/homecontent/` | Análises de usuários em PT-BR (com fallback para todos os idiomas) usando `User-Agent` de navegador e cookies de maioridade (`birthtime`, `wants_mature_content`, `mature_content`). |
| Nuuvem BR | Catálogo HTML (`nuuvem.com/br-pt/catalog/...`) | Parsing de dados embutidos de produtos e promoções em BRL oficial. |
| CheapShark | `cheapshark.com/api/1.0/deals` (`storeID`, `steamAppID`) | Ofertas da Epic Games, GOG, Ubisoft, GMG, Fanatical e outras lojas internacionais. |
| AwesomeAPI | `economia.awesomeapi.com.br/json/last/USD-BRL` | Taxa USD → BRL em cache de 1 hora para estimar preços internacionais. |

Os trailers na aba **Mídia & Trailers** são reproduzidos por `frontend/src/components/HlsVideoPlayer.tsx` usando **`hls.js`** com fallback automático para MP4/WebM e barra de controles OSD acessível pelo controle.

---

## 6. Build, Testes e Pipeline de Release

O workflow [`.github/workflows/release.yml`](../.github/workflows/release.yml) automatiza a entrega em Windows (`windows-latest`):

1. **Setup:** Go `1.23`, Node.js `22`, .NET `10.0.x`, Wails CLI `v2.11.0` e NSIS (`makensis`).
2. **Qualidade & Build:** `npm run build` no frontend, `go test ./...`, compilação do sidecar C# em `sidecar/bin` e `wails build -clean -nsis -platform windows/amd64` injetando `-ldflags "-X main.AppVersion=<versão>"`.
3. **Empacotamento:** gera `Pixelnite-Setup-windows-amd64.exe` (instalador NSIS) e `pixelnite-windows-amd64.zip` (bundle portátil contendo `pixelnite.exe` + `sidecar/bin/*`).
4. **Release (tags `v*`):** cria `dist/release-notes.md` com os commits entre a tag anterior e a atual (com link de comparação no GitHub) e publica a release via `softprops/action-gh-release`.

### Build local `wails dev` vs. Produção
- Em `wails dev`, `app.go` verifica `runtime.Environment(a.ctx).BuildType == "dev"` e retorna versão `"dev"` com `HasUpdate = false`, evitando alertas falsos de atualização durante o desenvolvimento.
- Em produção, o app compara `main.AppVersion` com a última release publicada no GitHub e permite atualização **in-place** via `updater.ApplyZipUpdate`.
