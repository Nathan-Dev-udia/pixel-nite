# Pendências e Roadmap — Pixelnite

Lista de melhorias planejadas e ideias para as próximas versões do Pixelnite.

## Interface & Temas

- [ ] **Rever o design dos modos** (`Pixelnite`, `PS5`, `PS4`, `Xbox`) — refinar espaçamentos, tipografia, transições e fidelidade visual (especialmente nos modos PS4 e PS5 e em monitores Ultrawide).
- [ ] **Editor e criador de telas/temas customizáveis** — permitir que o usuário edite e crie seus próprios layouts/visuais e **exporte/importe o design em JSON**.
- [ ] **Trailer de fundo** — baixar (ou vincular) o trailer do jogo para rodar automaticamente como vídeo de fundo na tela de detalhes.

## Controles & Hardware

- [x] **Cor do LED (lightbar) do controle de PS4** — permitir escolher a cor do DualShock 4 direto nas configurações do app (com opção de cor dinâmica por jogo ou nível de bateria).
- [x] **Navegação com `L1` / `R1` (`LB` / `RB`)** — usar os botões de ombro para alternar rapidamente entre abas (`Biblioteca` / `Últimos jogados`) e seções da interface.

## Biblioteca & Integrações

- [x] **Escanear pasta de jogos automaticamente** — selecionar uma pasta raiz, filtrar executáveis auxiliares/instaladores (`unins*`, `*crash*`, `*redist*`, etc.) e exibir um modal de revisão com checkboxes antes de importar.
- [ ] **Suporte a emuladores** — cadastrar emuladores e ROMs, associando argumentos de inicialização, capas e perfis de controle por console.
- [ ] **Sincronizar jogos da Steam e do Hydra** — importar jogos já instalados na Steam e, opcionalmente, no Hydra para facilitar a montagem da biblioteca.

## Saves & Nuvem

- [ ] **Backup automático de saves** — campo opcional de pasta de save por jogo (com sugestão automática nas pastas padrão do Windows: `AppData`, `LocalLow`, `My Games`, `Saved Games`), backup em background apenas ao encerrar a sessão, detecção de alterações, compressão rápida com trava/aviso para pastas muito grandes e rotação das últimas versões.
- [ ] **Exportação e sincronização com Firebase** — salvar e sincronizar biblioteca, tempo jogado, configurações e backups na nuvem via Firebase.
