# Arquitetura — Pixelnite

Guia técnico resumindo os componentes, fluxos de dados, integrações externas, plugins e pipeline de build/release do Pixelnite.

## 1. Visão Geral

O Pixelnite é dividido em 3 camadas:

1. **Host Desktop (Go 1.23+ / Wails v2.11 / WebView2):** gerencia persistência local, execução de jogos/emuladores/scripts, foco de janela no Windows, supervisão do sidecar de controles, integrações de lojas, streaming local de vídeos e atualizações automáticas.
2. **Frontend (React 18 / TypeScript / Vite 3):**
   - **Modo Desktop (Janela, `!isFullscreen`):** sempre renderiza o layout completo (`pixelnite`) com curadoria de backlog, edição em lote, Emuladores & ROMs, Plugins & Scripts, múltiplas opções de execução e abas avançadas no modal de edição.
   - **Modo Console (Tela Cheia, `isFullscreen`):** renderiza o tema escolhido (`ps5`, `ps4`, `xbox` ou `pixelnite`) otimizado para uso exclusivo com controle, incluindo sons de interface (`utils/uiSounds.ts`), ocultação automática do cursor e transições Jogo ↔ Menu.
3. **Sidecar de Controles (`sidecar/Pixelnite.InputBridge`, C# `.NET 10`):** lê controles **DualShock 4** via **HidSharp**, emula controles virtuais **Xbox 360** via **ViGEm.Client** (ViGEmBus), monitora **XInput** nativo sem re-emulação, aplica deadzone/lightbar e envia eventos normalizados em JSON ao backend Go.

---

## 2. Mapa de Pacotes Backend (`internal/`)

| Pacote | Arquivos principais | Responsabilidade |
| --- | --- | --- |
| `captures` | `capture_windows.go`, `store.go` | Captura de tela no Windows e persistência de metadados/imagens em `captures/`. |
| `deals` | `deals.go` | Loja: comparação de preços (Steam BR, Nuuvem BR, CheapShark), filtros de categoria, capas com hash CDN, mídia/trailers HLS e avaliações da Steam (`all` / `positive` / `negative`). |
| `emulators` | `emulators.go` | Presets (RetroArch, PCSX2, RPCS3, Dolphin, PPSSPP, DuckStation, Cemu, Ryujinx, Personalizado), CRUD em `emulators.json`, substituição `{rom}` e scanner recursivo de ROMs com limpeza de título. |
| `inputbridge` | `bridge.go` | Supervisão do sidecar `Pixelnite.InputBridge`, status ViGEmBus e instalador 1-clique. |
| `launcher` | `launcher.go`, `window_windows.go` | Execução de `.exe`/URIs/emuladores/opções extras (`LaunchWithOption`), disparo de hooks `before_launch`/`after_exit`, cronômetro ao vivo e manipulação avançada de foco/janela Win32. |
| `library` | `library.go` | Persistência da biblioteca (`library.json`), incluindo `completionStatus`, `tags`, `platform`, `emulatorId`, `romPath`, `launchOptions`, scripts por jogo e `BatchUpdate`. |
| `metadata` | `steam.go` | Busca PT-BR de título, sinopse, gêneros, capas e banners via Steam e leitura local de troféus (`Goldberg`, `GSE Saves`, `RUNE`, `CODEX`, `OnlineFix`). |
| `plugins` | `plugins.go` | Descoberta de plugins (`manifest.json`), templates prontos (Backup de Saves, Plano de Energia, Personalizado), scripts PowerShell globais/por jogo com variáveis `PIXELNITE_*` e logs em memória. |
| `scanner` | `scanner.go` | Scanner opcional de pastas locais `.exe` com filtros heurísticos. |
| `settings` | `settings.go` | Preferências (`settings.json`): tema, vídeos por tema, tela cheia inicial, sons de interface (`uiSoundsEnabled`), trailer de fundo (`backgroundTrailerEnabled`), Steam e calibração de controle. |
| `steam` | `api.go`, `auth.go`, `local.go`, `types.go` | Autenticação/sincronização Steam (Web API + leitura local de horas/biblioteca). |
| `stores` | `stores.go`, `epic.go`, `gog.go`, `xbox.go`, `ubisoft.go`, `ea.go`, `types.go` | Detecção e importação de jogos instalados nas principais lojas do Windows. |
| `updater` | `updater.go` | Consulta à API do GitHub Releases, download de assets e atualização in-place (`ApplyZipUpdate`). |
| `winproc` | `winproc_windows.go`, `winproc_other.go` | Criação de subprocessos no Windows sem abrir janelas extras de `cmd.exe`. |
| `wishlist` | `wishlist.go` | Persistência da Lista de Desejos, checagem de quedas de preço e notificações de promoção. |

---

## 3. Persistência de Dados (`%AppData%\pixelnite\`)

- `library.json` — jogos, capas/banners, horas, troféus, status de conclusão, tags, plataforma, emulador/ROM, opções de execução e scripts individuais.
- `settings.json` — tema de console, vídeos de abertura por tema, tela cheia inicial, `uiSoundsEnabled`, `backgroundTrailerEnabled`, credenciais Steam e ajustes de controle.
- `emulators.json` — perfis de emuladores configurados.
- `global-scripts.json` — scripts PowerShell globais (`preLaunchScript` / `postExitScript`).
- `plugins/<pasta>/manifest.json` — plugins locais da comunidade e seus scripts.
- `wishlist.json` — jogos acompanhados e estado de notificações de promoção.
- `captures/` — imagens e metadados da galeria de capturas.

Todos os dados ficam fora do diretório de instalação, preservando tudo entre atualizações.

---

## 4. Retorno ao Jogo no Windows & Modo Jogo

Quando um jogo está em execução ou minimizado:

1. **Filtro contra apps de sistema (`IsNonGameAppWindow`):** o watcher de foco (1s) e o callback `controller:home` ignoram Barra de Tarefas, Explorer, navegadores, Steam, Discord e outros utilitários, preservando o HWND real do jogo.
2. **Resolvedor em 3 camadas (`resolveReturnableGameHwnd`):**
   - Árvore de processos filhos do jogo lançado (`FindMainWindowByPIDTree`).
   - Última janela de jogo válida lembrada (`lastExternalHwnd`).
   - Busca ativa por título, executável ou pasta de trabalho (`FindGameWindowByHint`), incluindo janelas minimizadas (`IsIconic`).
3. **Troca confiável de foco (`FocusActiveGame`):**
   - Desbloqueia o foreground lock do Windows (`VK_MENU` neutro + `AllowSetForegroundWindow`).
   - Restaura (`ShowWindowAsync` / `ShowWindow(SW_RESTORE)`), pulsa Z-order (`TOPMOST` → `NOTOPMOST`), chama `SwitchToThisWindow` e `AttachThreadInput`.
   - Minimiza o Pixelnite diretamente via `runtime.WindowMinimise(ctx)` (HWND exato do WebView2) e aplica reforço de foco após 60ms.
4. **Modo Jogo:** enquanto o jogo está em foco, animações e sons da UI são pausados para preservar CPU/GPU.

---

## 5. Especificação de Plugins & Scripts (`internal/plugins`)

Cada plugin fica em uma subpasta de `%AppData%\pixelnite\plugins\` contendo um `manifest.json`:

```json
{
  "id": "meu-plugin",
  "name": "Meu Plugin",
  "version": "1.0.0",
  "author": "Comunidade",
  "description": "Descrição curta do plugin",
  "enabled": true,
  "hooks": {
    "onBeforeLaunch": "before.ps1",
    "onAfterExit": "after.ps1"
  }
}
```

### Variáveis de ambiente expostas ao PowerShell
- `PIXELNITE_EVENT` (`"before_launch"` ou `"after_exit"`)
- `PIXELNITE_GAME_ID`
- `PIXELNITE_GAME_TITLE`
- `PIXELNITE_GAME_EXE`
- `PIXELNITE_GAME_DIR`
- `PIXELNITE_PLATFORM`
- `PIXELNITE_DURATION_SEC` (duração da sessão no evento `after_exit`)

Todos os scripts rodam com `powershell.exe -NoProfile -ExecutionPolicy Bypass`, janela oculta (`winproc.HideWindow`) e timeout de **25 segundos**. A saída e eventuais erros são registrados nos últimos 50 logs em memória (visíveis na aba **Logs** do modal **Plugins & Scripts**).

---

## 6. Integrações Externas da Loja (`internal/deals`)

| Fonte | Endpoint / Método | Dados obtidos |
| --- | --- | --- |
| Steam `IStoreBrowseService` | `api.steampowered.com/IStoreBrowseService/GetItems/v1/` | URLs de assets com hash CDN (`main_capsule`, `library_capsule_2x`, `library_hero`) e resumo oficial de avaliações (global e PT-BR). |
| Steam Store | `featuredcategories`, `storesearch`, `appdetails`, busca por tags/gêneros | Destaques, promoções, preços em BRL oficial, sinopse PT-BR, capturas HD e trailers (`hls_h264`, `mp4`, `webm`). |
| Steam Community Reviews | `/app/<id>/homecontent/`, `/positivereviews/homecontent/`, `/negativereviews/homecontent/` | Análises de usuários em PT-BR (com fallback global), `User-Agent` de navegador e cookies de maioridade. |
| Nuuvem BR | Catálogo HTML (`nuuvem.com/br-pt/catalog/...`) | Parsing de dados embutidos de produtos e promoções em BRL oficial. |
| CheapShark | `cheapshark.com/api/1.0/deals` (`storeID`, `steamAppID`) | Ofertas da Epic Games, GOG, Ubisoft, GMG, Fanatical e outras lojas. |
| AwesomeAPI | `economia.awesomeapi.com.br/json/last/USD-BRL` | Taxa USD → BRL em cache de 1 hora. |

---

## 7. Build, Testes e Pipeline de Release (`.github/workflows/release.yml`)

1. **Setup:** Go `1.23`, Node.js `22`, .NET `10.0.x`, Wails CLI `v2.11.0` e NSIS (`makensis`).
2. **Qualidade & Build:** `npm run build` no frontend, `go test ./...`, build do sidecar C# em `sidecar/bin` e `wails build -clean -nsis -platform windows/amd64` injetando `-ldflags "-X main.AppVersion=<versão>"`.
3. **Empacotamento:** gera `Pixelnite-Setup-windows-amd64.exe` e `pixelnite-windows-amd64.zip`.
4. **Release (tags `v*`):** gera `dist/release-notes.md` com os commits entre a tag anterior e a atual e publica a release via `softprops/action-gh-release`.
5. **Dev vs. Produção:** em `wails dev`, `BuildType == "dev"` retorna versão `"dev"` e `HasUpdate = false`, evitando alertas falsos de atualização.
