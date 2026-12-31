# Política de Segurança — Pixelnite

A segurança dos jogadores e a transparência do código são prioridades no **Pixelnite**.

## Versões suportadas

Apenas a **última release publicada** recebe correções de segurança e atualizações:

| Versão | Suportada |
| --- | :---: |
| `v1.0.x` (mais recente) | ✅ |
| Versões anteriores | ❌ |

## Como reportar uma vulnerabilidade

**Não abra uma Issue pública** para falhas de segurança. Use o canal privado do GitHub:

- **GitHub Security Advisories:** https://github.com/Nathan-Dev-udia/pixel-nite/security/advisories/new

Inclua, se possível:
- Descrição do problema e impacto potencial
- Passos para reproduzir ou prova de conceito
- Versão do Pixelnite e do Windows utilizada

## Downloads oficiais e transparência de build

- Os downloads oficiais do Pixelnite existem **exclusivamente** em:
  https://github.com/Nathan-Dev-udia/pixel-nite/releases
- **Desconfie de anúncios em buscadores ou sites de terceiros** oferecendo instaladores do Pixelnite — sempre confira a URL do repositório oficial (`github.com/Nathan-Dev-udia/pixel-nite`).
- Todas as releases oficiais são compiladas publicamente pelo **GitHub Actions** a partir do código-fonte aberto deste repositório ([`.github/workflows/release.yml`](.github/workflows/release.yml)).

### Como verificar a integridade (SHA-256)

Cada release acompanha o arquivo `SHA256SUMS.txt`. Para conferir o instalador baixado no PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\Pixelnite-Setup-windows-amd64.exe
```

Compare o hash exibido com o valor correspondente em `SHA256SUMS.txt` da mesma release.

## Garantias de segurança no aplicativo

- **Auto-updater endurecido:** aceita downloads **apenas via HTTPS** nos domínios oficiais do repositório no GitHub (validando cada redirecionamento), confere o hash **SHA-256** contra `SHA256SUMS.txt` antes de aplicar e bloqueia ataques de *Zip Slip* na extração.
- **Sem senha de lojas:** a integração com a Steam usa **OpenID oficial** e leitura local de manifestos. O Pixelnite nunca pede nem armazena sua senha da Steam, Epic, GOG, Ubisoft ou EA.
- **Zero telemetria oculta:** o aplicativo não envia dados de uso, listas de jogos ou tokens para servidores próprios. Todos os seus dados ficam salvos localmente em `%AppData%\pixelnite\`.
- **Scripts/plugins locais:** caso você utilize a seção avançada de scripts ou plugins locais, revise sempre o conteúdo antes de ativar — scripts PowerShell são executados com as permissões do seu usuário Windows.

## Sobre o aviso do Windows Defender SmartScreen

Por ser um projeto open-source independente sem certificado comercial pago de assinatura de código (*code signing*), o Windows pode exibir o aviso do SmartScreen ao executar um instalador recém-publicado. Você pode sempre:
1. Conferir o hash `SHA256SUMS.txt` e o link do VirusTotal nas notas da release.
2. Verificar a atestação de proveniência (`actions/attest-build-provenance`) e os logs públicos da build no GitHub Actions.
3. Consultar nossa política de assinatura digital em [`CODE_SIGNING_POLICY.md`](CODE_SIGNING_POLICY.md).
4. Compilar o projeto diretamente do código-fonte seguindo o [`README.md`](README.md).
