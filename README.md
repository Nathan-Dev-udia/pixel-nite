# Pixelnite

Launcher de jogos para Windows estilo Playnite, feito com **Wails v2 (Go)** + **React/TypeScript** e um sidecar em **C# (.NET 10)** para suporte nativo a controles.

A proposta principal é permitir abrir jogos `.exe` instalados fora das lojas e jogar normalmente com controles **PS4 / DualShock 4** (emulados automaticamente como **Xbox 360 virtual via ViGEmBus**) ou **Xbox / XInput** sem precisar adicionar cada jogo na Steam.

## Funcionalidades atuais

- **Emulação automática de controle (DS4 → Xbox 360):**
  - Ao abrir um jogo com `Emular controle Xbox 360` ativado, o sidecar converte os inputs HID (USB e Bluetooth) do DualShock 4 em um controle virtual Xbox 360 via **ViGEmBus** e desliga ao fechar o jogo.
  - Controles nativos XInput (ex: GameSir T4 Nova Lite em modo Xbox) são preservados sem re-emulação para evitar *double input*.
  - Detecção de ViGEmBus independente do idioma do Windows + botão **1-clique `Instalar ViGEmBus`** na tela e no Menu Rápido.
- **Navegação 100% por controle com ícones dinâmicos:**
  - Navegação imediata ao abrir o app via sidecar (`D-Pad` / analógico, `A`/`✕`, `B`/`○`, `X`/`□`, `Y`/`△`, `Home`/`PS`/`Guide`).
  - A barra inferior e o Menu Rápido alternam automaticamente os ícones entre **PlayStation**, **Xbox** e **Teclado/Mouse** conforme o último dispositivo usado.
- **Telemetria de bateria no Menu Rápido:**
  - Exibe o nível de bateria de controles **PS4** (~10% + estado de carregamento) e **Xbox/XInput** (níveis da API do Windows / com fio).
- **Metadados e troféus em PT-BR (Steam):**
  - Busca automática e manual (*"Procurar online"* logo abaixo de *"Importar do PC"* para capa vertical e banner) usando a Steam em Português do Brasil (`IStoreBrowseService` para capas `600x900_2x` e banners `library_hero_2x`).
  - Puxa título oficial, sinopse, desenvolvedora, data de lançamento, gêneros e troféus em destaque.
  - Contabiliza troféus desbloqueados a partir de arquivos locais comuns no Windows (`Goldberg SteamEmu Saves`, `GSE Saves`, `RUNE`, `CODEX`, `OnlineFix`).
  - Permite importar capa vertical e banner diretamente do PC no modal **Editar jogo**.
- **Contabilização de horas ao vivo:**
  - Cronômetro atualizado segundo a segundo enquanto o jogo está em execução e soma automática do tempo total em `library.json` ao encerrar.
- **Vídeo de abertura em tela cheia (Ultrawide):**
  - Player de abertura (ex: intro do PS1) reproduzido ao entrar em tela cheia com streaming local via HTTP Range e 3 modos Ultrawide: **Ambient Blur**, **Preencher tela** e **Bordas pretas**.
- **Temas customizáveis:**
  - **Pixelnite (Padrão)** com abas **Biblioteca** e **Últimos jogados**, **PlayStation 5**, **PlayStation 4** e **Xbox**, trocáveis ao vivo pelo Menu Rápido.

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
| Menu Rápido | `PS` | `Guide` | `Home` |
| Tela cheia | — | — | `F11` |

## Pendências e Roadmap

Consulte [`arqu/PENDENCIAS.md`](arqu/PENDENCIAS.md) para acompanhar as próximas features planejadas.
