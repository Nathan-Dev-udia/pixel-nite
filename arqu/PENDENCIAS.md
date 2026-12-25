# Pendências e Roadmap — Pixelnite

Lista de melhorias concluídas e itens planejados para as próximas versões do Pixelnite.

## Concluído recentemente (`v1.0.1` – `v1.0.9`)

- [x] **Cor do LED (lightbar) do controle de PS4** — escolha de cor fixa, dinâmica por bateria ou desligada nas configurações de controle.
- [x] **Navegação com `L1` / `R1` (`LB` / `RB`)** — troca rápida entre abas na Biblioteca, na Loja e nos detalhes do produto (Visão Geral, Mídia & Trailers e Avaliações).
- [x] **Escanear pasta de jogos localmente** — seleção de pasta sob demanda, filtro de instaladores/utilitários (`unins*`, `*crash*`, `*redist*`, etc.) e modal de revisão com checkboxes antes de importar.
- [x] **Sincronização com Steam e lojas instaladas** — importação de jogos, conquistas e horas da Steam (API + leitura local) e detecção de jogos instalados de Epic Games, GOG, Xbox, Ubisoft Connect e EA App, com filtro por loja na Biblioteca.
- [x] **Telas de Configurações e Central de Notificações adaptativas** — layout visual alinhado ao tema selecionado (`PS5`, `PS4`, `Xbox`, `Pixelnite`), com agrupamento por categorias e notas de versão formatadas.
- [x] **Loja Pixelnite em tela cheia & Lista de Desejos** — comparação multi-loja em tempo real (Steam BR, Nuuvem BR, Epic Games, GOG e outras), filtros de Visão por loja e Categorias/Gêneros, player de trailers HLS com suporte ao controle, avaliações da Steam com filtro `Todas` / `Positivas` / `Negativas` e Lista de Desejos com notificações automáticas de promoção.
- [x] **Botão `Home`/`PS` em jogo e Modo Jogo de baixo consumo** — toque curto alterna para a Home do Pixelnite, segurar abre o Menu Rápido e o app reduz uso de CPU/GPU enquanto o jogo está rodando.
- [x] **Instalador Windows (NSIS), CI/CD e atualização in-place** — workflow GitHub Actions gerando instalador + bundle `.zip` com release notes automáticas e atualização direta pelo controle sem precisar do instalador manual.
- [x] **Fundo animado no tema PS4 e tela cheia inicial** — ondas suaves em movimento contínuo no PS4 e checkbox nas configurações para iniciar sempre em tela cheia.

## Próximas melhorias planejadas

### Interface & Temas
- [ ] **Editor e criador de telas/temas customizáveis** — permitir que o usuário edite e crie seus próprios layouts/visuais e **exporte/importe o design em JSON**.
- [ ] **Trailer de fundo automático na Biblioteca** — reproduzir opcionalmente o trailer do jogo em segundo plano na tela de detalhes da biblioteca.

### Biblioteca, Emuladores & Integrações
- [ ] **Suporte a emuladores** — cadastrar emuladores e ROMs, associando argumentos de inicialização, capas e perfis de controle por console.
- [ ] **Integração opcional com Hydra Launcher** — importar jogos e metadados gerenciados pelo Hydra para facilitar a montagem da biblioteca.

### Saves & Nuvem
- [ ] **Backup automático de saves** — campo opcional de pasta de save por jogo (com sugestão automática nas pastas padrão do Windows: `AppData`, `LocalLow`, `My Games`, `Saved Games`), backup em background ao encerrar a sessão, detecção de alterações, compressão rápida com aviso para pastas grandes e rotação das últimas versões.
- [ ] **Exportação e sincronização em nuvem (ex.: Firebase)** — salvar e sincronizar biblioteca, tempo jogado, configurações e backups entre dispositivos.

### Distribuição Windows
- [ ] **Assinatura digital (code signing) do instalador Windows** — eliminar o aviso do Windows Defender SmartScreen ao executar o instalador pela primeira vez.
