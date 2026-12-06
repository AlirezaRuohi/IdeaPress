# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · **Português (Brasil)** · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[Instalar WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Código-fonte 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Notas da versão](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

Gerencie o WordPress pelo **ChatGPT e pelo Codex**. O servidor MCP do IdeaPress executa as ferramentas do WordPress e devolve o resultado na mesma conversa. A conexão funciona sem uma interface separada de bate-papo ou chave de API do modelo.

## Componentes

- **WordPress Bridge 1.0.0** gerencia arquivos de temas, prévias, publicação, reversão e importação de mídia.
- **Servidor MCP 1.0.0** usa Streamable HTTP e OAuth/PKCE e protege as credenciais.
- **Pacote ChatGPT/Codex** gerado a partir da URL pública do servidor, com manifesto, conexão OAuth, ícone e instruções.
- **Painel de conexões** para adicionar sites, autorizar clientes e revisar alterações. Oferece navegação por teclado e ajuda pesquisável em persa em `/#help`, acessível também pela tela de entrada.

Um proprietário pode conectar vários sites e clientes OAuth com uma cota compartilhada. A transferência nativa funciona com Worker 1.0.0 e Bridge 0.8.0 ou posterior. [Transferência de arquivos e imagens destacadas (persa)](../NATIVE-MEDIA.fa.md)

## Implantação na Cloudflare

A versão inclui Worker, armazenamento D1 persistente, OAuth, migrações e configuração do Wrangler. [Configuração no plano gratuito (persa)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

Para atualizar, copie `cloudflare/wrangler.jsonc` e `cloudflare/.secrets.json` para os mesmos caminhos. Preserve o nome do Worker, o ID do D1 e `ENCRYPTION_KEY`. Se faltarem os vínculos Browser ou Queue, execute `npm run cf:upgrade`. Depois, execute `npm ci`, `npm run cf:build` e `npm run cf:deploy`. No Windows CMD, use `npm.cmd`. Consulte `/health` para ver a versão implantada.

## Servidor Node

Use Node.js 24.18 ou posterior e npm. O Python 3 é necessário para recriar o ZIP do WordPress. O ZIP lançado pode ser instalado diretamente.

```sh
npm ci
npm run setup
npm start
```

Abra `http://localhost:3100` e entre com `ADMIN_PASSWORD` do arquivo `.env`. Mantenha esse arquivo privado. Para clientes web, sirva o endpoint por HTTPS e configure `PUBLIC_URL` com a origem pública. Os usuários se conectam pelo próprio cliente.

Instale `dist/ideapress-bridge-1.0.0.zip` no WordPress. Em **Meus sites**, informe a URL HTTPS pública e o nível de acesso. Abra o link e autorize no WordPress. Também é possível começar em **Ferramentas → IdeaPress**. A senha de aplicativo é uma opção avançada. Mantenha a senha principal do WordPress em sigilo. São aceitas instalações de site único com HTTPS público.

## Conectar ChatGPT e Codex

Com o servidor disponível por HTTPS, baixe o pacote na página de conexões ou gere-o com verificação online.

```sh
npm run package:chatgpt
```

O arquivo `dist/ideapress-chatgpt-codex-1.0.0.zip` inclui `plugin.json`, `mcp.json` e um guia comum. Usa o endpoint público e não contém credenciais. Após implantar o serviço, instale o pacote na conta do cliente. [OAuth, cliente e CLI (persa)](../CHATGPT-CODEX.fa.md)

## Recursos e aprovações

São 112 ferramentas para sites, conteúdo, mídia, comentários, categorias, tags, revisões, configurações, temas, arquivos, prévias, publicação e reversão. Também há operações compatíveis no Elementor e atualizações em lote.

As conexões começam no modo estrito. No modo equilibrado, o proprietário pode autorizar previamente ações de baixo risco por site e conexão. Aprove mudanças sensíveis no painel ou em um cartão compatível. Uma autorização pode cobrir até 20 edições do mesmo item em 30 minutos. Ativar código e alterar o estado de publicação exige autorização separada. Propostas expiram em 30 minutos. Gravações exigem o hash da versão lida. Falhas não são repetidas automaticamente.

Publicar um tema exige revisão da prévia e backup recente dos arquivos e do banco. A validação de PHP em arquivos de tema usa PHP CLI. Snippets nativos usam o analisador do PHP. A conexão MCP funciona sem `OPENAI_API_KEY`.

## Testes e hospedagem

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

Para testes no navegador, execute `npx playwright install chromium` e `npm run test:browser`. Use um ambiente de homologação e uma referência revisada para comparações visuais. Use disco persistente para SQLite e faça backup de `.env` junto com os dados. Execute Node em uma única instância. Na Cloudflare, preserve D1 e a chave privada de criptografia em Worker Secrets. As duas opções atendem a um proprietário.

[Implantação](../DEPLOYMENT.md) · [Ferramentas](../TOOLS.md) · [Arquitetura e segurança](../ARCHITECTURE.md) · [Validação](../VALIDATION.md) · [Painel (persa)](../WORKSPACE-0.10.fa.md) · [Homologação (persa)](../STAGING.fa.md) · [Histórico](../../CHANGELOG.md)

IdeaPress tem desenvolvimento independente e licença GPL-2.0-or-later. [Comparação com WPVibe (persa)](../WPVIBE-REVIEW.fa.md) · [Notas 0.9.0 (persa)](../REVIEW-0.9.fa.md) · [Correção 0.9.1 (persa)](../HOTFIX-0.9.1.fa.md)
