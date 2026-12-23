# Plataforma Tua · controle de carteira

Frontend executivo (Vite + React + TypeScript) da Plataforma Tua.

- **Guia de estilo e componentes:** [`docs/ESTILO.md`](docs/ESTILO.md) — paleta, kit
  (`src/components/tua`), paleta de comandos (⌘K), tempo real, movimento, densidade e checklist
  para tela nova.
- **Acessos e permissões:** [`docs/TUA-ACESSOS.md`](docs/TUA-ACESSOS.md)
- **Produto e arquitetura:** [`docs/TUA.md`](docs/TUA.md)

## Comandos

```bash
pnpm install
pnpm dev            # desenvolvimento
pnpm build          # build de produção
pnpm test:access    # testes de acesso (node --test)
pnpm test:access:browser  # spec de navegador (exige vite em 127.0.0.1:5173)
```
