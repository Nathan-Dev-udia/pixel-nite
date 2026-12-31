# Pixelnite

Launcher de jogos para Windows estilo console/Playnite, construído com **Wails v2.11 (Go 1.23+)**, **React 18 / TypeScript / Vite** e um sidecar em **C# (.NET 10)** para suporte nativo a controles.

O app separa claramente duas experiências:
- **Modo Desktop (Janela):** layout completo para gerenciar bibliotecas grandes com mouse e teclado — **Emuladores & ROMs**, **Curadoria de Backlog & Edição em Lote**, **Múltiplas Opções de Execução**, **Plugins & Scripts PowerShell** e configurações avançadas.
- **Modo Console (Tela Cheia / `F11`):** experiência simplificada para controlar 100% pelo gamepad, com temas **PlayStation 5**, **PlayStation 4**, **Steam Deck**, **Xbox** e **Pixelnite**, sons de interface, ocultação automática do mouse e transições suaves entre jogo e menu.

---

## Funcionalidades

### Controles, Emulação & Experiência Console
- **Emulação automática (DS4 → Xbox 360):** ao iniciar um jogo com `Emular controle Xbox 360` ativado, o sidecar converte os inputs HID (USB e Bluetooth) do DualShock 4 em um controle virtual Xbox 360 via **ViGEmBus** e desativa ao fechar o jogo.
- **Preservação de XInput nativo:** controles Xbox/XInput não são re-emulados, evitando *double input*.
- **Instalação 1-clique do ViGEmBus:** detecção independente do idioma do Windows + botão **`Instalar ViGEmBus`** na interface e no Menu Rápido.
- **Navegação 100% por controle:** `D-Pad`/analógicos, `A`/`✕`, `B`/`○`, `X`/`□`, `Y`/`△`, `LB`/`RB` (`L1`/`R1`) e `Home`/`PS`/`Guide`, com **ícones SVG dinâmicos** (PlayStation, Xbox e Teclado/Mouse).
- **Ocultação automática do cursor:** ao começar a usar o controle, o ponteiro do mouse some automaticamente e reaparece ao mover/clicar o mouse ou pressionar qualquer tecla.
- **Sons de interface (`Web Audio API`):** efeitos sonoros sutis e afinados por tema ao navegar, alternar abas, confirmar, voltar, abrir o Menu Rápido, receber notificações e iniciar jogos (com opção **`Sons da interface`** nas Configurações).
- **Telemetria e calibração:** bateria (PS4 e Xbox/XInput), cor do LED (lightbar) do DualShock 4 (fixa, dinâmica por bateria ou desligada), deadzone radial com radar ao vivo, inversão de eixo Y e troca de botões frontais (`A↔B` / `X↔Y`).
- **Botão `Home`/`PS` e `Start`/`Options` durante o jogo + Retorno confiável:** toque curto em `Home`/`PS` alterna entre o jogo e a Home do Pixelnite com **transição suave** (`zoom + fade`); segurar abre o **Menu Rápido**. Pressionar **`Start`/`Options`** (ou `O` no teclado) abre o **menu universal do jogo** em qualquer layout — com **`Voltar para o jogo`**, **`Fechar jogo`** (funciona tanto em `.exe` diretos quanto em jogos Steam/Epic), edição, troféus e captura.
- **Notificação de troféu estilo PS5 sobre jogos:** overlay nativo Win32 com arte real da conquista, taça metálica por raridade (`Platina`, `Ouro`, `Prata`, `Bronze`) e posicionamento adaptado por tema.
- **Splash inteligente de abertura (até 25s):** mantém a arte do jogo em tela cheia com zoom suave enquanto o jogo carrega e fecha automaticamente assim que a janela do jogo assume o foco.
- **Modo Jogo de baixo consumo:** reduz o uso de CPU/GPU do launcher em segundo plano enquanto um jogo está aberto.

### Modo Desktop (Janela) vs. Modo Console (Tela Cheia)
- **Modo Janela (`!isFullscreen`):** sempre abre o layout padrão **Desktop** completo, expondo atalhos e configurações avançadas (**Emuladores**, **Edição em lote**, **Opções de Execução**, **Plugins & Scripts**).
- **Modo Tela Cheia (`isFullscreen` / `F11`):** aplica o tema de console selecionado (**PlayStation 5**, **PlayStation 4** com ondas animadas suaves, **Steam Deck Gaming Mode**, **Xbox** ou **Pixelnite**) com menus limpos e otimizados para o controle.
- **Alternância rápida:** botão **`Modo Console`** / **`Modo Desktop`** no topo (ou `F11`).
- **Telas adaptativas & vídeo de abertura:** Configurações agrupadas, Biblioteca, Troféus e Central de Notificações acompanham o tema ativo; suporta vídeo de abertura em tela cheia distinto por tema (modos Ultrawide: Ambient Blur, Preencher tela e Bordas pretas).
- **Trailer de fundo na Biblioteca (opcional):** ative em **Configurações** para tocar, sem som, o trailer do jogo selecionado atrás da tela nos visuais Pixelnite, PlayStation 5, Steam Deck e Xbox. Pausa com menus abertos ou janela sem foco e não roda com um jogo aberto.

### Emuladores & ROMs
- **Modelos prontos integrados:** **RetroArch**, **PCSX2 (PS2)**, **RPCS3 (PS3)**, **Dolphin (GameCube / Wii)**, **PPSSPP (PSP)**, **DuckStation (PS1)**, **Cemu (Wii U)**, **Ryujinx (Switch)** e **Personalizado**.
- **Configuração simples:** executável do emulador, pasta de ROMs, template de argumentos com `{rom}`, extensões aceitas, plataforma e toggle de emulação Xbox 360 (DS4).
- **Importação automática de ROMs:** scanner recursivo que limpa tags de região/revisão (`(USA)`, `(Europe)`, `[!]`, `(Rev 1)`), ignora ROMs já importadas e permite buscar capas em PT-BR ao importar em lote.

### Curadoria de Backlog & Modo Desktop
- **Status de conclusão:** `Jogando`, `Na fila (Backlog)`, `Zerado`, `Platinado / 100%`, `Pausado` e `Abandonado`, com badges nos cards e filtro dedicado no topo.
- **Tags personalizadas & Plataforma:** crie e remova tags livremente por jogo e filtre a biblioteca por tag, status, loja ou gênero.
- **Edição em lote:** botão **`Editar em lote`** (ou `Ctrl+Click` nos cards) abre barra flutuante para definir status, adicionar tag ou excluir vários jogos de uma só vez.
- **Múltiplas opções de execução por jogo:** cadastre variantes extras (ex.: `DirectX 12`, `DirectX 11`, `Launcher de Mods`). Ao iniciar o jogo, um seletor navegável por mouse, teclado ou controle permite escolher qual opção abrir.

### Ecossistema de Plugins & Scripts
- **Plugins da comunidade (`%AppData%\pixelnite\plugins\<pasta>\manifest.json`):** ative/desative, teste, remova e abra a pasta de extensões direto no modal **Plugins & Scripts**.
- **3 modelos prontos em 1 clique:**
  - **Backup Automático de Saves** (`onAfterExit`)
  - **Plano de Energia / Performance** (`onBeforeLaunch` / `onAfterExit`)
  - **Modelo Personalizado** (`before.ps1` / `after.ps1` documentando todas as variáveis)
- **Scripts PowerShell globais e por jogo:** executados ocultamente (sem janelas extras de terminal) antes de abrir (`before_launch`) e após encerrar (`after_exit`) cada jogo, com timeout de 25s, variáveis `PIXELNITE_*` e aba de **Logs** com saída e erros.

### Loja Pixelnite & Lista de Desejos
- **Tela dedicada em tela cheia:** acessível logo após **Biblioteca** na Home, comparando preços em tempo real entre **Steam BR**, **Nuuvem BR**, **Epic Games ao vivo** (incluindo jogos grátis da semana), **GOG BR** e lojas internacionais (USD → BRL), com abertura direta nos apps instalados da Steam e Epic Games.
- **Navegação PS5 por Categorias & Coleções:** aba **`Novidades`** com vitrine "Em alta" enxuta, cards visuais **"Explorar por Categoria"** e **"Explorar por Loja"**, além da aba dedicada **`Coleções`**. Ao abrir qualquer categoria, loja ou aba **`Promoções`**, os jogos exibem em grade vertical de 4 colunas fácil de navegar no controle.
- **Filtros de Visão e Categorias/Gêneros:** `Melhores preços`, `Steam`, `Nuuvem`, `Epic Games`, `GOG`, `Outras` + `Em Destaque`, `Top Avaliados`, `Grátis`, `Até R$ 50`, `Indie`, `Ação`, `RPG`, `Aventura`, `Terror`, `Estratégia`, `Corrida & Esportes`, `Simulação`.
- **Página de detalhes (`L1` / `R1`):**
  - **Visão Geral & Preços:** destaque por filtro ativo, menor preço em verde e resumo de avaliações da Steam.
  - **Mídia & Trailers:** capturas HD e player `hls.js` (com fallback MP4/WebM) 100% controlável pelo gamepad (`↑` foca os controles, `✕` pausa/reproduz, volume, mudo e tela cheia).
  - **Avaliações:** resumo global e PT-BR da Steam com filtro **`Todas` | `Positivas` | `Negativas`**.
- **Lista de Desejos & Notificações:** integrada à Biblioteca em todos os layouts, com toast estilo PS5 ao adicionar e avisos automáticos de promoção.

### Biblioteca, Integrações & Atualizações Automáticas
- **Sincronização com Steam:** importa jogos, conquistas e horas jogadas (API + arquivos locais).
- **Outras lojas instaladas:** detecta e importa jogos de **Epic Games**, **GOG**, **Xbox**, **Ubisoft Connect** e **EA App**, com filtro por loja na Biblioteca.
- **Scanner opcional de pastas `.exe`**, metadados PT-BR via Steam (`IStoreBrowseService`), leitura local de conquistas (`Goldberg`, `GSE Saves`, `RUNE`, `CODEX`, `OnlineFix`) e galeria de **Capturas**.
- **Atualizações automáticas & instalador Windows:** checagem via GitHub Releases (ignorada em `wails dev`), Central de Notificações adaptativa com notas de versão formatadas, **atualização in-place pelo controle** e CI/CD GitHub Actions gerando instalador NSIS + `.zip` portátil.

---

## Segurança & Transparência

- **Open-source com builds públicas:** todas as releases oficiais são compiladas automaticamente pelo **GitHub Actions** ([`.github/workflows/release.yml`](.github/workflows/release.yml)) e publicadas **exclusivamente** em [GitHub Releases](https://github.com/Nathan-Dev-udia/pixel-nite/releases).
- **Verificação SHA-256:** cada release inclui `SHA256SUMS.txt`. O auto-updater aceita downloads apenas via HTTPS nos domínios oficiais do GitHub (incluindo redirecionamentos), valida o hash SHA-256 antes de extrair/executar e bloqueia *Zip Slip*.
- **Zero telemetria e sem senhas:** integração Steam via OpenID oficial; todos os dados ficam apenas em `%AppData%\pixelnite\`.
- **Leve e nativo:** executável Go + Wails com ~14 MB (usa o WebView2 do próprio Windows, sem Electron) e sidecar C# **standalone** (`self-contained`, não exige `.NET 10 Runtime`).

Consulte [`SECURITY.md`](SECURITY.md) e [`CODE_SIGNING_POLICY.md`](CODE_SIGNING_POLICY.md) para detalhes, verificação de hash, política de assinatura e reporte de vulnerabilidades.

---

## Instalação (Usuários Windows)

1. Acesse [GitHub Releases](https://github.com/Nathan-Dev-udia/pixel-nite/releases).
2. Baixe **`Pixelnite-Setup-windows-amd64.exe`** (instalador recomendado) ou **`pixelnite-windows-amd64.zip`** (portátil).
3. Todos os dados do usuário ficam em **`%AppData%\pixelnite\`** — atualizar ou reinstalar o app **preserva** biblioteca, emuladores, plugins, lista de desejos e configurações.

---

## Arquitetura

```text
pixelnite/
├── app.go                        # Bindings Wails, streaming local de vídeo e foco de janela
├── main.go                       # Inicialização Wails e AssetServer Middleware
├── .github/workflows/
│   └── release.yml               # CI/CD: build, testes, NSIS, bundle ZIP e release notes
├── internal/
│   ├── captures/                 # Galeria de capturas (%AppData%/pixelnite/captures/)
│   ├── deals/                    # Loja: Steam BR, Nuuvem BR, CheapShark, HLS e reviews
│   ├── emulators/                # Perfis, presets e scanner de ROMs (emulators.json)
│   ├── inputbridge/              # Supervisão do sidecar C#, ViGEmBus e instalador 1-clique
│   ├── launcher/                 # Execução, opções extras, hooks, foco Win32 e tempo ao vivo
│   ├── library/                  # Biblioteca, status, tags, lote e launchOptions (library.json)
│   ├── metadata/                 # Metadados PT-BR, capas/banners Steam e troféus locais
│   ├── plugins/                  # Plugins manifest.json, scripts PowerShell globais e logs
│   ├── scanner/                  # Scanner opcional de pastas locais de jogos (.exe)
│   ├── settings/                 # Preferências (settings.json, tema, sons, tela cheia)
│   ├── steam/                    # Sincronização Steam (API + arquivos locais)
│   ├── stores/                   # Detecção/importação: Epic, GOG, Xbox, Ubisoft e EA
│   ├── updater/                  # Checagem de releases e atualização in-place
│   ├── winproc/                  # Subprocessos Windows sem janelas extras de console
│   └── wishlist/                 # Lista de desejos e notificações de promoção
├── sidecar/
│   └── Pixelnite.InputBridge/    # Sidecar C# (.NET 10): HidSharp + ViGEm.Client + XInputMonitor
├── frontend/src/
│   ├── components/               # HomeMenu, EmulatorsModal, PluginsModal, LaunchOptionModal, StoreDealsView, etc.
│   └── utils/uiSounds.ts         # Motor de sons de interface via Web Audio API
├── build/windows/                # Ícone, manifesto, info.json e installer NSIS
├── docs/
│   ├── ARQUITETURA.md            # Guia técnico detalhado de arquitetura e integrações
│   └── PENDENCIAS.md             # Roadmap e histórico de entregas
└── SECURITY.md                   # Política de segurança e verificação de integridade
```

Consulte [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) para detalhes técnicos de cada camada.

---

## Como compilar e rodar (Desenvolvedores)

### Pré-requisitos
- **Go 1.23+** e **[Wails CLI v2.11](https://wails.io/)**
- **Node.js 22+** e `npm`
- **.NET SDK 10** *(apenas para compilar o sidecar `Pixelnite.InputBridge`; usuários finais das releases **não** precisam ter o .NET 10 Runtime instalado)*
- **NSIS (`makensis`)** *(opcional, apenas para gerar o instalador Windows)*
- Driver **ViGEmBus** no Windows *(instalável em 1 clique dentro do app)*

```powershell
# 1. Publicar o sidecar C# standalone (self-contained single-file)
Remove-Item -Recurse -Force .\sidecar\bin -ErrorAction SilentlyContinue
dotnet publish .\sidecar\Pixelnite.InputBridge\Pixelnite.InputBridge.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:PublishTrimmed=false -o .\sidecar\bin

# 2. Rodar em desenvolvimento
wails dev

# 3. Testes e build do frontend
go test ./...
Set-Location .\frontend; npm run build

# 4. Gerar executável (não use -clean se wails dev estiver aberto)
wails build -platform windows/amd64

# 5. Executável + instalador NSIS
wails build -clean -nsis -platform windows/amd64
```

Para publicar uma nova release automática no GitHub Actions:
```powershell
git tag v1.0.x
git push origin v1.0.x
```

---

## Atalhos

| Ação | PlayStation | Xbox | Teclado |
| --- | :---: | :---: | :---: |
| Navegar | `D-Pad` / Analógico | `D-Pad` / Analógico | `Setas` |
| Jogar / Retomar / Confirmar / Pausar trailer | `✕` | `A` | `Enter` |
| Baixar info PT-BR | `△` | `Y` | Botão na tela |
| Editar jogo | `□` | `X` | Botão na tela |
| Voltar / Fechar / Sair do splash | `○` | `B` | `Esc` |
| Alternar abas (Biblioteca / Loja / Detalhes) | `L1` / `R1` | `LB` / `RB` | `Shift+Tab` / `Tab` |
| Seleção em lote (Modo Desktop) | — | — | `Ctrl + Clique` |
| Focar controles do player de trailer | `↑` | `↑` | `↑` / Mouse |
| Home / Voltar ao jogo / Menu Rápido | `PS` (segurar = Menu Rápido) | `Guide` (segurar = Menu Rápido) | `Home` |
| Opções do jogo (Retomar / Fechar / Editar) | `Options` | `Start` | `O` |
| Alternar Modo Desktop ↔ Modo Console (Tela Cheia) | — | — | `F11` |

---

## Documentação adicional & Licença

- [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) — arquitetura técnica, pacotes backend, foco Win32 e CI/CD.
- [`docs/PENDENCIAS.md`](docs/PENDENCIAS.md) — roadmap e pendências do projeto.
- [`SECURITY.md`](SECURITY.md) — política de segurança, verificação SHA-256 e reporte de vulnerabilidades.
- [`LICENSE`](LICENSE) — distribuído sob a licença **MIT**.
