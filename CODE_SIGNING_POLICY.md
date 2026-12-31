# Política de Assinatura de Código — Pixelnite

Este documento descreve a política de assinatura digital e proveniência de builds do **Pixelnite** (`https://github.com/Nathan-Dev-udia/pixel-nite`), estruturada conforme os requisitos do programa gratuito para projetos open-source da **SignPath Foundation** (`https://signpath.org/`).

## Identidade e licença

- **Projeto:** Pixelnite (launcher de jogos open-source para Windows)
- **Licença:** MIT ([`LICENSE`](LICENSE)) — sem licenciamento comercial duplo e sem código proprietário embutido.
- **Assinatura de código (quando ativa):** certificados fornecidos gratuitamente pela **SignPath Foundation** via **SignPath.io**.

## Escopo dos artefatos

**Artefatos produzidos e elegíveis para assinatura:**
- `Pixelnite-Setup-windows-amd64.exe` — instalador NSIS gerado a partir deste repositório
- `pixelnite.exe` — executável principal (Go + Wails)
- `Pixelnite.InputBridge.exe` — sidecar de controles (C# / .NET 10 self-contained)

**Não incluídos na assinatura:**
- Bibliotecas de sistema do Windows e WebView2 Runtime (assinados pela Microsoft)
- Drivers de terceiros instalados opcionalmente pelo usuário (ex.: ViGEmBus, assinado pelo mantenedor oficial)
- Scripts ou plugins locais adicionados manualmente pelo usuário

## Proveniência e integridade das builds

- Todas as releases oficiais são compiladas **exclusivamente** no **GitHub Actions** a partir de tags públicas (`v*`) usando [`.github/workflows/release.yml`](.github/workflows/release.yml).
- Cada release gera automaticamente:
  - **`SHA256SUMS.txt`** com o hash SHA-256 exato do instalador e do pacote portátil `.zip`
  - **GitHub Artifact Attestations** (`actions/attest-build-provenance`), comprovando criptograficamente a origem da build
  - **Links diretos do VirusTotal** nas notas da release

## Papéis e reporte de segurança

- **Committer / Reviewer / Approver:** `Nathan-Dev-udia` (mantenedor do repositório oficial)
- **Reporte de vulnerabilidades ou anomalias de assinatura:** consulte [`SECURITY.md`](SECURITY.md)

---

## Guia rápido para o mantenedor ativar automações opcionais

### 1. Envio automático para o VirusTotal (opcional)
1. Crie uma conta gratuita no [VirusTotal](https://www.virustotal.com/) e copie sua **API Key**.
2. Em **GitHub → Settings → Secrets and variables → Actions → Secrets**, crie:
   - `VIRUSTOTAL_API_KEY` = sua chave da API
3. Nas próximas tags (`v*`), o workflow enviará o instalador automaticamente para análise e os links já aparecem nas notas da release.

### 2. Assinatura gratuita via SignPath Foundation (elimina SmartScreen)
1. Solicite uma assinatura open-source em [signpath.org](https://signpath.org/) informando este repositório (`LICENSE` MIT + este arquivo `CODE_SIGNING_POLICY.md` + `SECURITY.md`).
2. Após aprovação, em **GitHub → Settings → Secrets and variables → Actions**:
   - **Secret:** `SIGNPATH_API_TOKEN`
   - **Variables:** `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG`
3. O passo de assinatura em `.github/workflows/release.yml` será ativado automaticamente antes da geração do `SHA256SUMS.txt`.
