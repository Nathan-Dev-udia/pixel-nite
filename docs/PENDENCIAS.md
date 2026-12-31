# Pendências e Roadmap — Pixelnite

Lista de melhorias concluídas e itens planejados para as próximas versões do Pixelnite.

## Concluído recentemente

- [x] **Cor do LED (lightbar) do controle de PS4** — cor fixa, dinâmica por bateria ou desligada nas configurações de controle.
- [x] **Navegação com `L1` / `R1` (`LB` / `RB`)** — troca rápida entre abas na Biblioteca, na Loja e nos detalhes do produto.
- [x] **Escanear pasta de jogos localmente** — seleção sob demanda, filtro de instaladores/utilitários e modal de revisão em lote.
- [x] **Sincronização com Steam e lojas instaladas** — importação de jogos, conquistas e horas da Steam + detecção de Epic, GOG, Xbox, Ubisoft Connect e EA App, com filtro por loja na Biblioteca.
- [x] **Telas de Configurações e Central de Notificações adaptativas** — visual alinhado ao tema ativo (`PS5`, `PS4`, `Steam Deck`, `Xbox`, `Pixelnite`), com agrupamento por categorias e notas de versão formatadas.
- [x] **Loja Pixelnite em tela cheia & Lista de Desejos** — comparação multi-loja em tempo real (Steam BR, Nuuvem BR, Epic Games ao vivo e GOG BR), filtros de Visão e Categorias/Gêneros, aba `Coleções`, grade vertical de 4 colunas, abertura direta nos apps da Steam/Epic, trailers HLS controláveis pelo gamepad, avaliações da Steam (`Todas` / `Positivas` / `Negativas`) e alertas automáticos de promoção.
- [x] **Botão `Home`/`PS` em jogo, retorno confiável e Modo Jogo de baixo consumo** — resolvedor de janela em 3 camadas no Windows (árvore de PIDs, janela lembrada e busca ativa por título/executável), `SwitchToThisWindow` + `runtime.WindowMinimise`, toque curto/segurar e redução de uso de CPU/GPU em jogo.
- [x] **Transições Jogo ↔ Menu, sons de interface, splash de 25s e ocultação automática do mouse** — animações zoom + fade, áudio sintetizado (`Web Audio API`) com toggle nas Configurações, tela de abertura inteligente que fecha ao jogo assumir foco e ocultação do cursor ao usar o controle.
- [x] **Modo Desktop (Janela) vs. Modo Console (Tela Cheia)** — janela sempre abre o layout Desktop completo; tela cheia (`F11`) abre o layout de console simplificado.
- [x] **Layout Steam Deck (Gaming Mode)** — início com fita de recentes expansível, biblioteca em pôsteres `2:3`, página do jogo com estatísticas/conquistas, propriedades em 2 colunas e barra lateral esquerda acionada pelo botão `PIXEL MENU` / `Home`.
- [x] **Notificação de troféu estilo PS5 sobre jogos** — overlay nativo Win32 com arte real da conquista (`iconURL`), taça metálica por raridade (`Platina`, `Ouro`, `Prata`, `Bronze`) e posicionamento por tema.
- [x] **Botão `Start` / `Options` com menu universal de jogo** — permite retomar/fechar jogos em execução ou minimizados (incluindo jogos abertos via Steam/Epic), editar metadados, acessar troféus e capturar tela em qualquer layout.
- [x] **Emuladores e ROMs** — presets prontos (RetroArch, PCSX2, RPCS3, Dolphin, PPSSPP, DuckStation, Cemu, Ryujinx e Personalizado), scanner recursivo de ROMs com limpeza de título e importação em lote.
- [x] **Curadoria pesada de backlog e múltiplas opções de execução** — status de conclusão (`Jogando`, `Na fila`, `Zerado`, `Platinado / 100%`, `Pausado`, `Abandonado`), tags personalizadas, plataforma, edição em lote (`Ctrl+Click` / barra flutuante) e seletor de opções extras (`DirectX 12`, `DirectX 11`, `Launcher de Mods`).
- [x] **Instalador Windows (NSIS), CI/CD e atualização in-place** — GitHub Actions gerando instalador + bundle `.zip` + `SHA256SUMS.txt` com release notes automáticas e atualização direta pelo controle.
- [x] **Sidecar C# (`Pixelnite.InputBridge`) standalone** — publicado como executável único `self-contained` (`win-x64`), sem exigir `.NET 10 Runtime` instalado no PC do usuário.
- [x] **Auto-updater endurecido** — allowlist de domínios HTTPS oficiais do GitHub (incluindo redirecionamentos) e validação `SHA-256` antes de extrair ou executar atualizações.
- [x] **Fundo animado no tema PS4, tela cheia inicial e volume do vídeo de abertura** — ondas suaves em movimento contínuo no PS4, opção para iniciar sempre em tela cheia e slider de volume (0–100%, em passos de 10).
- [x] **Layouts dedicados Nintendo Switch (Dark) e Xbox Series X|S** — telas `Home`, `Todos os Softwares`, `Álbum`, `Perfil/Atividade`, `Meus jogos e apps` e `Configurações` dedicadas, fiéis às referências visuais.
- [x] **Capturas agrupadas por jogo + Copiar imagem nativo (`Ctrl+C`)** — pastas por jogo no Desktop e cópia direta para a área de transferência do Windows via Win32 `CF_DIB`.
- [x] **Modal "Adicionar jogo" em 2 abas + Status automático** — aba manual (`.exe` em primeiro lugar com busca/prévia automática na Steam) e aba `Conectar lojas`; status automático (`Não iniciado`, `Jogando`, `Na fila`, `Zerado`, `Platinado`, `Pausado` após 10,5 dias e `Abandonado` após 30 dias).
- [x] **Loja aprimorada & auto-cura de capas Steam** — carrosséis paginados sem cortes, categoria `Simulação` filtrada, validação estrita de títulos/AppIDs, novo ícone/nome `"Loja"` e atualização automática de capas antigas da Steam no startup.
- [x] **Banco de dados `dev` isolado & segurança de release (Issue #1)** — `%AppData%\pixelnite-dev\` separado da produção, `CODE_SIGNING_POLICY.md`, `actions/attest-build-provenance@v2`, `SHA256SUMS.txt` e hooks opcionais de VirusTotal e SignPath.io.
- [x] **Trailer de fundo automático na Biblioteca** ([#7](https://github.com/Nathan-Dev-udia/pixel-nite/issues/7)) — opção desligada por padrão que toca, sem som, o trailer da Steam atrás do jogo selecionado nos visuais Pixelnite, PS5, Steam Deck e Xbox; pausa com menus abertos ou janela sem foco e para enquanto um jogo está aberto.

## Próximas melhorias planejadas

### Interface & Temas
- [ ] **Editor e criador de layouts/temas declarativos** ([#6](https://github.com/Nathan-Dev-udia/pixel-nite/issues/6)) — permitir personalizar e criar novos fronts (sem execução de código arbitrário) com preview ao vivo e **exportação/importação segura em JSON/ZIP** pela comunidade.

### Integrações & Nuvem
- [ ] **Integração opcional com Hydra Launcher** ([#8](https://github.com/Nathan-Dev-udia/pixel-nite/issues/8)) — importar jogos e metadados gerenciados pelo Hydra.
- [ ] **Sincronização em nuvem (ex.: Firebase)** ([#9](https://github.com/Nathan-Dev-udia/pixel-nite/issues/9)) — salvar e sincronizar biblioteca, tempo jogado, configurações e backups entre dispositivos.

### Distribuição & Segurança
- [ ] **Assinatura digital (code signing) do instalador Windows** ([#1](https://github.com/Nathan-Dev-udia/pixel-nite/issues/1)) — avaliar SignPath.io (open-source) ou Azure Trusted Signing para eliminar o aviso do Windows Defender SmartScreen.
- [ ] **Link de relatório do VirusTotal nas notas da release** ([#1](https://github.com/Nathan-Dev-udia/pixel-nite/issues/1)) — publicar link público do scan do instalador junto ao `SHA256SUMS.txt`.
