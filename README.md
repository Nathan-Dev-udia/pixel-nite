# Pixelnite

Launcher de jogos para Windows estilo console/Playnite, construído com **Wails v2.11 (Go 1.23+)**, **React 18 / TypeScript / Vite** e um sidecar em **C# (.NET 10)** para suporte nativo a controles.

A proposta é reunir seus jogos (instalados localmente ou em diferentes lojas) em uma experiência 100% navegável pelo controle, com emulação automática de **DualShock 4 → Xbox 360 virtual (ViGEmBus)**, temas de console, loja comparadora de preços, avaliações da Steam e atualizações automáticas.

---

## Funcionalidades

### Controles, Emulação & Menu em Jogo
- **Emulação automática (DS4 → Xbox 360):** ao iniciar um jogo com `Emular controle Xbox 360` ativado, o sidecar converte os inputs HID (USB e Bluetooth) do DualShock 4 em um controle virtual Xbox 360 via **ViGEmBus** e desativa a emulação ao encerrar o jogo.
- **Preservação de XInput nativo:** controles Xbox/XInput (ex.: GameSir T4 Nova Lite em modo Xbox) não são re-emulados, evitando *double input*.
- **Detecção e instalação 1-clique:** identifica o driver ViGEmBus independentemente do idioma do Windows e oferece botão **`Instalar ViGEmBus`** direto na interface e no Menu Rápido.
- **Navegação 100% por controle:** `D-Pad`/analógicos, `A`/`✕`, `B`/`○`, `X`/`□`, `Y`/`△`, `LB`/`RB` (`L1`/`R1`) e `Home`/`PS`/`Guide`, com **ícones SVG dinâmicos** que alternam automaticamente entre **PlayStation**, **Xbox** e **Teclado/Mouse**.
- **Telemetria e personalização do controle:** nível de bateria (PS4 e Xbox/XInput), **cor do LED (lightbar)** do DualShock 4 (fixa, dinâmica por bateria ou desligada), ajuste de **zona morta (drift)** radial com radar ao vivo, inversão de eixo Y e inversão de botões frontais (`A↔B` / `X↔Y`).
- **Botão `Home`/`PS` durante o jogo:** toque curto alterna entre o jogo e a Home do Pixelnite; segurar abre o **Menu Rápido** sobreposto.
- **Modo Jogo de baixo consumo:** reduz o uso de CPU/GPU do launcher em segundo plano enquanto um jogo está em execução.

### Temas de Console & Telas Adaptativas
- **4 layouts completos** trocáveis em tempo real: **PlayStation 5**, **PlayStation 4** (com ondas animadas em movimento suave), **Xbox** e **Pixelnite**.
- **Telas que acompanham o tema ativo:** **Configurações** (agrupadas por categoria), **Biblioteca**, **Troféus** e **Central de Notificações**.
- **Vídeo de abertura em tela cheia por tema:** permita definir um vídeo distinto para cada layout, com streaming local via HTTP Range e 3 modos Ultrawide (**Ambient Blur**, **Preencher tela** e **Bordas pretas**).
- **Tela cheia na inicialização:** opção nas Configurações para sempre abrir o app em tela cheia.

### Loja Pixelnite & Lista de Desejos
- **Tela dedicada em tela cheia:** acessível diretamente na Home (logo após **Biblioteca**), sem interferência do fundo do último jogo selecionado.
- **Comparação de preços em tempo real:** consulta **Steam BR**, **Nuuvem BR**, **Epic Games**, **GOG** e outras lojas internacionais (com conversão aproximada USD → BRL via cotação atual), destacando a oferta mais barata em verde e fixando no topo a loja da **Visão** selecionada.
- **Filtros de Visão e Categorias/Gêneros:** filtre por loja (`Melhores preços`, `Steam`, `Nuuvem`, `Epic Games`, `GOG`, `Outras`) e por categoria (`Em Destaque`, `Top Avaliados`, `Grátis`, `Até R$ 50`, `Indie`, `Ação`, `RPG`, `Aventura`, `Terror`, `Estratégia`, `Corrida & Esportes`, `Simulação`).
- **Página de detalhes com 3 abas (`L1` / `R1`):**
  - **Visão Geral & Preços:** comparação entre todas as lojas com ícones oficiais, card resumo de avaliações da Steam e botão de Lista de Desejos.
  - **Mídia & Trailers:** galeria de capturas HD e player de trailers customizado (`hls.js` + fallback MP4/WebM) com controle total pelo gamepad (`↑` foca os controles do player, `✕` pausa/reproduz, volume, mudo e tela cheia).
  - **Avaliações:** veredito global e em Português (Brasil) da Steam com análises da comunidade e filtro **`Todas` | `Positivas` | `Negativas`** navegável pelo controle.
- **Lista de Desejos & Alertas de Promoção:** integrada à Biblioteca em todos os layouts, com card de confirmação estilo PS5 ao adicionar e notificações automáticas quando um jogo entra em promoção.

### Biblioteca, Integrações & Metadados PT-BR
- **Sincronização com Steam:** importa jogos, conquistas e horas jogadas (combinando API da Steam e arquivos locais).
- **Integração com outras lojas:** detecta e importa jogos instalados de **Epic Games**, **GOG**, **Xbox**, **Ubisoft Connect** e **EA App**.
- **Filtro por loja na Biblioteca:** filtre rapidamente seus jogos por Steam, Epic Games, GOG, Xbox, Ubisoft, EA ou Manual / Local.
- **Scanner opcional de pastas locais:** analisa pastas escolhidas sob demanda, filtra instaladores/utilitários (`unins*`, `*crash*`, `*redist*`, etc.), sugere o `.exe` principal (incluindo `*-Win64-Shipping.exe`) e abre revisão em lote antes de importar.
- **Metadados e troféus em PT-BR:** busca automática e manual via Steam (`IStoreBrowseService`) para capas `600x900_2x`, banners `library_hero_2x`, sinopse, gêneros e troféus em destaque; lê conquistas desbloqueadas de arquivos locais (`Goldberg`, `GSE Saves`, `RUNE`, `CODEX`, `OnlineFix`).
- **Capturas e tempo de jogo ao vivo:** galeria de capturas de tela integrada e cronômetro atualizado segundo a segundo enquanto o jogo está aberto.

### Atualizações Automáticas & Instalador Windows
- **Verificação automática via GitHub Releases:** exibe aviso no ícone de notificações do topo quando há nova versão publicada (desativado automaticamente em `wails dev` para evitar falsos alertas).
- **Central de Notificações adaptativa:** exibe notas da versão formatadas, alertas de promoção da Lista de Desejos e botão **`Limpar notificações`**.
- **Atualização in-place sem sair do controle:** baixa e aplica o pacote de atualização automaticamente e reinicia o Pixelnite sem precisar percorrer o instalador manualmente.
- **CI/CD com GitHub Actions:** cada tag `v*` gera automaticamente o instalador Windows (**NSIS**) `Pixelnite-Setup-windows-amd64.exe`, o pacote portátil `pixelnite-windows-amd64.zip` e as notas da release a partir dos commits.

---

## Instalação (Usuários Windows)

1. Acesse a página de [GitHub Releases](https://github.com/Nathan-Dev-udia/pixel-nite/releases).
2. Baixe **`Pixelnite-Setup-windows-amd64.exe`** (instalador recomendado) ou **`pixelnite-windows-amd64.zip`** (versão portátil).
3. Seus dados (biblioteca, configurações, lista de desejos e capturas) ficam salvos em **`%AppData%\pixelnite\`** — portanto atualizar ou reinstalar o app **não apaga** nada.

---

## Arquitetura

```text
pixelnite/
├── app.go                        # Bindings Wails, streaming local de vídeo e detecção de modo dev
├── main.go                       # Inicialização Wails e AssetServer Middleware
├── .github/workflows/
│   └── release.yml               # CI/CD: build, testes, NSIS, bundle ZIP e release notes automáticas
├── internal/
│   ├── captures/                 # Galeria de capturas de tela (%AppData%/pixelnite/captures/)
│   ├── deals/                    # Loja: Steam BR, Nuuvem BR, CheapShark, mídia HLS e reviews Steam
│   ├── inputbridge/              # Supervisão do sidecar C#, status ViGEmBus e instalador 1-clique
│   ├── launcher/                 # Execução de jogos, foco de janela, Modo Jogo e tempo ao vivo
│   ├── library/                  # Persistência da biblioteca (%AppData%/pixelnite/library.json)
│   ├── metadata/                 # Metadados PT-BR, capas/banners Steam e leitura local de troféus
│   ├── scanner/                  # Scanner opcional de pastas de jogos com filtros heurísticos
│   ├── settings/                 # Preferências (%AppData%/pixelnite/settings.json)
│   ├── steam/                    # Sincronização Steam (API + leitura local de horas/biblioteca)
│   ├── stores/                   # Detecção/importação: Epic, GOG, Xbox, Ubisoft e EA
│   ├── updater/                  # Checagem de releases, download e atualização in-place
│   ├── winproc/                  # Helpers de processos Windows sem janelas de console extras
│   └── wishlist/                 # Lista de desejos e alertas de promoção
├── sidecar/
│   └── Pixelnite.InputBridge/    # Sidecar C# (.NET 10): HidSharp + ViGEm.Client + XInputMonitor
├── frontend/
│   └── src/components/           # UI React/TS (HomeMenu, StoreDealsView, HlsVideoPlayer, etc.)
├── build/
│   └── windows/                  # Ícone, manifesto, info.json e assets do instalador NSIS
├── docs/
│   └── ARQUITETURA.md            # Guia técnico detalhado de arquitetura e integrações
└── arqu/
    └── PENDENCIAS.md             # Roadmap e histórico de entregas
```

Para detalhes técnicos sobre o fluxo do sidecar, integrações da loja e pipeline de release, consulte [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

---

## Como compilar e rodar (Desenvolvedores)

### Pré-requisitos
- **Go 1.23+** e **[Wails CLI v2.11](https://wails.io/)**
- **Node.js 22+** e `npm`
- **.NET SDK 10** (para compilar o sidecar `Pixelnite.InputBridge`)
- **NSIS (`makensis`)** *(opcional, apenas para gerar o instalador Windows)*
- Driver **ViGEmBus** no Windows *(pode ser instalado pelo botão 1-clique dentro do app)*

### 1. Compilar o sidecar C#
```powershell
dotnet build .\sidecar\Pixelnite.InputBridge\Pixelnite.InputBridge.csproj -c Release -o .\sidecar\bin
```

### 2. Rodar em desenvolvimento
```powershell
wails dev
```

### 3. Executar testes e build do frontend
```powershell
go test ./...
Set-Location .\frontend; npm run build
```

### 4. Gerar o executável (e opcionalmente o instalador NSIS)
```powershell
# Apenas executável (não use -clean se wails dev estiver aberto)
wails build -platform windows/amd64

# Executável + instalador NSIS
wails build -clean -nsis -platform windows/amd64
```
O binário é gerado em `.\build\bin\pixelnite.exe`.

### 5. Publicar uma nova release
```powershell
git tag v1.0.x
git push origin v1.0.x
```
O GitHub Actions executará os testes, compilará o sidecar, gerará o instalador e o `.zip` portátil e publicará a release automaticamente.

---

## Atalhos

| Ação | PlayStation | Xbox | Teclado |
| --- | :---: | :---: | :---: |
| Navegar | `D-Pad` / Analógico | `D-Pad` / Analógico | `Setas` |
| Jogar / Confirmar / Pausar trailer | `✕` | `A` | `Enter` |
| Baixar info PT-BR | `△` | `Y` | Botão na tela |
| Editar jogo | `□` | `X` | Botão na tela |
| Voltar / Fechar / Sair de tela cheia | `○` | `B` | `Esc` |
| Alternar abas (Biblioteca / Loja / Detalhes) | `L1` / `R1` | `LB` / `RB` | `Shift+Tab` / `Tab` |
| Focar controles do player de trailer | `↑` | `↑` | `↑` / Mouse |
| Menu Rápido (toque curto em jogo volta à Home) | `PS` (segurar em jogo) | `Guide` (segurar em jogo) | `Home` |
| Alternar tela cheia | — | — | `F11` |

---

## Documentação adicional

- [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) — arquitetura técnica, pacotes backend, integrações da Loja e CI/CD.
- [`arqu/PENDENCIAS.md`](arqu/PENDENCIAS.md) — roadmap e pendências do projeto.
