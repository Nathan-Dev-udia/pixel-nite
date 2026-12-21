# Pixelnite

Launcher de jogos para Windows estilo Playnite, feito com **Wails v2 (Go)** + **React/TypeScript** e um sidecar em **C# (.NET 10)** para suporte nativo a controles.

A proposta principal é permitir abrir jogos `.exe` instalados fora das lojas e jogar normalmente com controles **PS4 / DualShock 4** (emulados automaticamente como **Xbox 360 virtual via ViGEmBus**) ou **Xbox / XInput** sem precisar adicionar cada jogo na Steam.

## Funcionalidades atuais

- **Emulação automática de controle (DS4 → Xbox 360):**
  - Ao abrir um jogo com `Emular controle Xbox 360` ativado, o sidecar converte os inputs HID (USB e Bluetooth) do DualShock 4 em um controle virtual Xbox 360 via **ViGEmBus** e desliga ao fechar o jogo.
  - Controles nativos XInput (ex: GameSir T4 Nova Lite em modo Xbox) são preservados sem re-emulação para evitar *double input*.
  - Detecção de ViGEmBus independente do idioma do Windows + botão **1-clique `Instalar ViGEmBus`** na tela e no Menu Rápido.
- **Navegação 100% por controle com ícones visuais:**
  - Navegação imediata ao abrir o app via sidecar (`D-Pad` / analógico, `A`/`✕`, `B`/`○`, `X`/`□`, `Y`/`△`, `LB`/`RB` ou `L1`/`R1`, `Home`/`PS`/`Guide`).
  - Use **`L1`/`R1`** (`LB`/`RB` no Xbox ou `Tab`/`Shift+Tab` no teclado) para alternar entre as abas **Biblioteca** e **Últimos jogados** (ou pular 5 jogos nos temas **PS5** e **PS4**).
  - A barra inferior, as abas e o Menu Rápido exibem **ícones SVG dos botões** alternando automaticamente entre **PlayStation**, **Xbox** e **Teclado/Mouse** conforme o último dispositivo usado.
- **Telemetria de bateria e configurações de controle:**
  - Exibe o nível de bateria de controles **PS4** (~10% + estado de carregamento) e **Xbox/XInput** (níveis da API do Windows / com fio).
  - **Configurar controle** (pelo ícone `⚙` na barra de status ou pelo Menu Rápido): escolha da **cor do LED (lightbar) do DualShock 4** (cor fixa, dinâmica por bateria ou desligado).
  - **Configurações avançadas recolhíveis:** ajuste de **zona de drift** radial (analógico esquerdo/direito e gatilhos L2/R2) com radar ao vivo, inversão de eixo Y e troca de botões frontais (`A↔B` / `X↔Y`).
- **Metadados e troféus em PT-BR (Steam):**
  - Busca automática e manual (*"Procurar online"* logo abaixo de *"Importar do PC"* para capa vertical e banner) usando a Steam em Português do Brasil (`IStoreBrowseService` para capas `600x900_2x` e banners `library_hero_2x`).
  - Puxa título oficial, sinopse, desenvolvedora, data de lançamento, gêneros e troféus em destaque.
  - Contabiliza troféus desbloqueados a partir de arquivos locais comuns no Windows (`Goldberg SteamEmu Saves`, `GSE Saves`, `RUNE`, `CODEX`, `OnlineFix`).
  - Permite importar capa vertical e banner diretamente do PC no modal **Editar jogo**.
- **Contabilização de horas ao vivo:**
  - Cronômetro atualizado segundo a segundo enquanto o jogo está em execução e soma automática do tempo total em `library.json` ao encerrar.
- **Vídeo de abertura em tela cheia por layout (Ultrawide):**
  - Player de abertura (ex: intro do PS1/PS4/PS5) vinculado a cada layout/tema — é possível definir um vídeo diferente para **Pixelnite**, **PS5**, **PS4** e **Xbox**.
  - Reproduzido ao entrar em tela cheia com streaming local via HTTP Range e 3 modos Ultrawide: **Ambient Blur**, **Preencher tela** e **Bordas pretas**.
- **Temas customizáveis:**
  - **Pixelnite (Padrão)** com abas **Biblioteca** e **Últimos jogados**, **PlayStation 5**, **PlayStation 4** e **Xbox**, trocáveis ao vivo pelo Menu Rápido.
- **Scanner opcional de pastas de jogos:**
  - Permite escanear uma **pasta específica** sob demanda ou salvar **pastas raiz configuradas (opcional)** — nada é executado automaticamente ao abrir o app.
  - Filtra instaladores, crash handlers e utilitários comuns (`unins*`, `*crash*`, `*redist*`, etc.), detecta executáveis já adicionados e recomenda o `.exe` principal (incluindo `*-Win64-Shipping.exe` da Unreal).
  - Exibe um modal de revisão com checkboxes e edição de título antes de importar em lote.

## Arquitetura

```text
pixelnite/
├── app.go                        # Bindings Wails e streaming local de vídeo
├── main.go                       # Inicialização Wails e AssetServer Middleware
├── internal/
│   ├── library/                  # Persistência da biblioteca (%AppData%/pixelnite/library.json)
│   ├── launcher/                 # Execução de .exe, tempo ao vivo e atualização de troféus
│   ├── inputbridge/              # Supervisão do sidecar, status ViGEmBus e instalador 1-clique
│   ├── metadata/                 # Busca PT-BR, capas/banners Steam e leitura local de troféus
│   ├── scanner/                  # Scanner opcional de pastas de jogos com filtros heurísticos
│   └── settings/                 # Preferências (%AppData%/pixelnite/settings.json)
├── sidecar/
│   └── Pixelnite.InputBridge/    # Sidecar C# (.NET 10): HidSharp + ViGEm.Client + XInputMonitor
├── frontend/                     # UI React + TypeScript (Vite)
└── arqu/
    └── PENDENCIAS.md             # Roadmap e pendências do projeto
```

## Como compilar e rodar

### Pré-requisitos
- Go 1.23+ e [Wails v2 CLI](https://wails.io/)
- Node.js 18+ e npm
- .NET SDK 10 (apenas para compilar o sidecar `Pixelnite.InputBridge`)
- Driver **ViGEmBus** no Windows (pode ser instalado pelo botão 1-clique dentro do próprio app)

### 1. Compilar o sidecar C#
```powershell
dotnet build .\sidecar\Pixelnite.InputBridge\Pixelnite.InputBridge.csproj -c Release -o .\sidecar\bin
```

### 2. Rodar em desenvolvimento
```powershell
wails dev
```

### 3. Gerar o executável final
```powershell
wails build
```
O binário será gerado em `.\build\bin\pixelnite.exe`.

## Atalhos

| Ação | PlayStation | Xbox | Teclado |
| --- | :---: | :---: | :---: |
| Navegar | `D-Pad` / Analógico | `D-Pad` / Analógico | `Setas` |
| Jogar / Confirmar | `✕` | `A` | `Enter` |
| Baixar info PT-BR | `△` | `Y` | Botão na tela |
| Editar jogo | `□` | `X` | Botão na tela |
| Voltar / Fechar | `○` | `B` | `Esc` |
| Alternar abas / Pular 5 jogos | `L1` / `R1` | `LB` / `RB` | `Shift+Tab` / `Tab` |
| Menu Rápido | `PS` | `Guide` | `Home` |
| Tela cheia | — | — | `F11` |

## Pendências e Roadmap

Consulte [`arqu/PENDENCIAS.md`](arqu/PENDENCIAS.md) para acompanhar as próximas features planejadas.
