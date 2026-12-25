# Pendências e Roadmap — Pixelnite

Lista de melhorias concluídas e itens planejados para as próximas versões do Pixelnite.

## Concluído recentemente

- [x] **Cor do LED (lightbar) do controle de PS4** — cor fixa, dinâmica por bateria ou desligada nas configurações de controle.
- [x] **Navegação com `L1` / `R1` (`LB` / `RB`)** — troca rápida entre abas na Biblioteca, na Loja e nos detalhes do produto.
- [x] **Escanear pasta de jogos localmente** — seleção sob demanda, filtro de instaladores/utilitários e modal de revisão em lote.
- [x] **Sincronização com Steam e lojas instaladas** — importação de jogos, conquistas e horas da Steam + detecção de Epic, GOG, Xbox, Ubisoft Connect e EA App, com filtro por loja na Biblioteca.
- [x] **Telas de Configurações e Central de Notificações adaptativas** — visual alinhado ao tema ativo (`PS5`, `PS4`, `Xbox`, `Pixelnite`), com agrupamento por categorias e notas de versão formatadas.
- [x] **Loja Pixelnite em tela cheia & Lista de Desejos** — comparação multi-loja em tempo real (Steam BR, Nuuvem BR, Epic, GOG e outras), filtros de Visão e Categorias/Gêneros, trailers HLS controláveis pelo gamepad, avaliações da Steam (`Todas` / `Positivas` / `Negativas`) e alertas automáticos de promoção.
- [x] **Botão `Home`/`PS` em jogo, retorno confiável e Modo Jogo de baixo consumo** — resolvedor de janela em 3 camadas no Windows (árvore de PIDs, janela lembrada e busca ativa por título/executável), `SwitchToThisWindow` + `runtime.WindowMinimise`, toque curto/segurar e redução de uso de CPU/GPU em jogo.
- [x] **Transições Jogo ↔ Menu, sons de interface, splash de 25s e ocultação automática do mouse** — animações zoom + fade, áudio sintetizado (`Web Audio API`) com toggle nas Configurações, tela de abertura inteligente que fecha ao jogo assumir foco e ocultação do cursor ao usar o controle.
- [x] **Modo Desktop (Janela) vs. Modo Console (Tela Cheia)** — janela sempre abre o layout Desktop completo; tela cheia (`F11`) abre o layout de console simplificado.
- [x] **Emuladores e ROMs** — presets prontos (RetroArch, PCSX2, RPCS3, Dolphin, PPSSPP, DuckStation, Cemu, Ryujinx e Personalizado), scanner recursivo de ROMs com limpeza de título e importação em lote.
- [x] **Curadoria pesada de backlog e múltiplas opções de execução** — status de conclusão (`Jogando`, `Na fila`, `Zerado`, `Platinado / 100%`, `Pausado`, `Abandonado`), tags personalizadas, plataforma, edição em lote (`Ctrl+Click` / barra flutuante) e seletor de opções extras (`DirectX 12`, `DirectX 11`, `Launcher de Mods`).
- [x] **Ecossistema de plugins e scripts pré/pós-jogo** — suporte a extensões locais (`manifest.json`), 3 templates prontos (incluindo **Backup Automático de Saves** e **Plano de Energia**), scripts PowerShell globais e por jogo com variáveis `PIXELNITE_*` e aba de logs.
- [x] **Instalador Windows (NSIS), CI/CD e atualização in-place** — GitHub Actions gerando instalador + bundle `.zip` com release notes automáticas e atualização direta pelo controle.
- [x] **Fundo animado no tema PS4 e tela cheia inicial** — ondas suaves em movimento contínuo no PS4 e opção para iniciar sempre em tela cheia.

## Próximas melhorias planejadas

### Interface & Temas
- [ ] **Editor e criador de telas/temas customizáveis** — permitir editar e criar layouts/visuais próprios e **exportar/importar o design em JSON**.
- [ ] **Trailer de fundo automático na Biblioteca** — reproduzir opcionalmente o trailer do jogo em segundo plano na tela de detalhes da biblioteca.

### Integrações & Nuvem
- [ ] **Integração opcional com Hydra Launcher** — importar jogos e metadados gerenciados pelo Hydra.
- [ ] **Sincronização em nuvem (ex.: Firebase)** — salvar e sincronizar biblioteca, tempo jogado, configurações e backups entre dispositivos.

### Distribuição Windows
- [ ] **Assinatura digital (code signing) do instalador Windows** — eliminar o aviso do Windows Defender SmartScreen ao executar o instalador pela primeira vez.
