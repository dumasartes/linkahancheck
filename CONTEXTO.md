# LinkahanCheck

## Visao geral

MVP mobile-first para inventariar comodos de imoveis alugados. A pessoa registra tres fotos de angulos diferentes antes do check-in, repete os mesmos enquadramentos apos o checkout e recebe uma analise indicativa de possiveis diferencas. A analise nao e prova; a revisao e decisao final sao humanas.

## Estado atual do projeto

- Frontend e API executam localmente com Wrangler em `http://localhost:8787`.
- O ambiente local foi iniciado com sucesso usando `npm.cmd run dev`.
- Node.js LTS e dependencias npm estao instalados neste computador. O PowerShell pode bloquear `npm.ps1`; nesses casos use `npm.cmd`.
- O arquivo local `.dev.vars` existe e contem as configuracoes Supabase. Ele e ignorado pelo Git; nao copiar seus valores para documentacao, codigo ou commits.
- O frontend local usa um projeto Supabase hospedado na nuvem. Portanto, cadastros, fotos e dados criados durante testes podem ser gravados nesse projeto real; nao e um emulador local do banco.
- O SQL Editor do Supabase mostrou as tabelas `rooms`, `room_photos` e `analyses`.
- O provedor de login por e-mail estava habilitado na tela de configuracao. Confirmar se a senha minima foi ajustada para 8 caracteres, conforme o `minlength` do formulario.
- A logo da marca esta aplicada no cabecalho, favicon e manifest. A identidade visual usa vermelho, dourado, preto e fundos claros.
- O deploy publico, a configuracao de secrets no Cloudflare, a verificacao do bucket e das politicas RLS e o teste ponta a ponta ainda precisam ser concluidos.
- A instalacao npm informou uma vulnerabilidade alta no `npm audit`; investigar e resolver/aceitar formalmente antes de uma publicacao de producao. Nao executar `npm audit fix` sem revisar as alteracoes propostas.

## Stack e arquitetura

- HTML, CSS e JavaScript puro (ES modules); sem framework de frontend.
- Cloudflare Worker em `functions/worker.js`, com assets estaticos servidos de `public/`.
- Supabase Auth, Postgres e Storage para contas, inventarios e fotos.
- Workers AI para comparar imagens; a chamada de IA usa recurso remoto da Cloudflare.
- Capacitor 7 para empacotar a aplicacao web como app Android.
- O cliente busca as configuracoes publicas do Supabase em `/api/config`; o Worker le os valores do ambiente e nao os embute no bundle do frontend.

## Estrutura principal

```text
/
├── public/
│   ├── app.js                 # Fluxo de login, inventario, fotos e analises
│   ├── app-config.js          # apiBaseUrl usado especialmente pelo APK
│   ├── index.html             # Interface e metadados web
│   ├── styles.css             # Layout e identidade visual
│   ├── logo-linkahan.svg      # Logo vetorial servida pelo app
│   ├── logo-linkahan.png      # Logo raster para icones
│   └── manifest.webmanifest   # Metadados PWA
├── functions/
│   └── worker.js              # API, CORS, configuracao e analise com IA
├── supabase/
│   └── migrations/
│       └── 202612260001_initial_inventory.sql
├── logo-linkahan.svg          # Arquivo fonte da logo selecionada
├── logo-linkahan.png          # Arquivo fonte raster da logo
├── .dev.vars.example         # Modelo de configuracao local sem valores reais
├── capacitor.config.json
├── package.json
└── wrangler.toml
```

## Modelo de dados e privacidade

- `rooms`: comodos de cada usuario.
- `room_photos`: fotos por comodo, fase (`reference` ou `checkout`) e angulo de 1 a 3.
- `analyses`: resultado indicativo e estado da revisao humana.
- Bucket Storage esperado: `linkahan-photos`, privado; aceita JPEG ate 8 MiB segundo a migracao.
- As tabelas usam RLS e as politicas devem limitar acesso aos dados do proprio usuario.
- Verificar no painel do Supabase que RLS e todas as politicas estao ativas e que o bucket privado existe. A tabela aparecer no Table Editor, sozinha, nao confirma essas configuracoes.
- Fotos de referencia e checkout ficam no Storage privado. A imagem composta enviada para analise e mantida em memoria durante a solicitacao do Worker.
- A chave `publishable`/`anon` e apropriada para uso publico no cliente desde que RLS esteja correto. Nunca usar nem expor a chave `service_role`.
- Fotos podem conter dados pessoais: testar com imagens apropriadas, definir retencao e explicar ao usuario como excluir fotos e dados.

## Desenvolvimento local

Requisitos: Node.js 20 ou superior. Dependencias estao no `package.json` e `package-lock.json`.

1. Criar `.dev.vars` a partir de `.dev.vars.example` e preencher `SUPABASE_URL` e `SUPABASE_ANON_KEY` do projeto de desenvolvimento.
2. Instalar dependencias, se necessario: `npm.cmd install`.
3. Iniciar: `npm.cmd run dev`.
4. Abrir `http://localhost:8787`; parar o servidor com `Ctrl+C`.

O script `dev` usa `wrangler dev --local`. O Worker/asset local continua falando com o Supabase hospedado configurado em `.dev.vars`. O binding local de Workers AI nao oferece a analise; o Wrangler alerta que Workers AI e um recurso remoto e pode gerar custos.

`npm.cmd run dev:remote` usa a execucao remota do Wrangler; requer autenticacao Cloudflare e configuracao correspondente. Usar Workers AI somente apos verificar conta, licenca/termos do modelo e custos.

## Configuracao do Supabase

- Configurar localmente em `.dev.vars`; o arquivo esta no `.gitignore`.
- No Cloudflare, definir `SUPABASE_URL` e `SUPABASE_ANON_KEY` como secrets do Worker.
- Habilitar Email em Authentication > Providers.
- Para testes locais, incluir a origem/redirect `http://localhost:8787/**` no Supabase Authentication > URL Configuration. Adicionar a URL publicada quando existir.
- A senha minima recomendada e 8 caracteres para corresponder ao formulario.
- Se a confirmacao de e-mail estiver ativa, testar recebimento e redirecionamento. Para producao, configurar SMTP proprio.
- A migracao inicial criou tabelas e politicas. Ela nao e idempotente para `CREATE TABLE`; como uma execucao posterior retornou `relation "rooms" already exists`, nao reexecutar o arquivo completo cegamente. Conferir tabelas, RLS, policies e bucket no painel. Alteracoes futuras de schema devem ser novas migracoes versionadas.

## Identidade visual

- Logo Linkahan selecionada nos arquivos fonte `logo-linkahan.svg` e `logo-linkahan.png`; copias de producao estao em `public/`.
- Cores-base da marca: vermelho `#D32F2F`, vermelho escuro `#B71C1C`, dourado `#D4AF37`, preto `#111111`, branco e tons quentes claros.
- O SVG e usado no cabecalho e como favicon; o PNG e usado no icone touch/manifest.
- Manter contraste, acessibilidade, linguagem clara e prioridade mobile ao alterar o visual.

## Publicacao web e Worker

1. Criar/selecionar conta Cloudflare e autenticar com `npx.cmd wrangler login`.
2. Configurar `SUPABASE_URL` e `SUPABASE_ANON_KEY` como secrets do Worker (nao como valores versionados).
3. Configurar Workers AI e aceitar os termos/licenca do modelo `@cf/meta/llama-3.2-11b-vision-instruct`, se solicitado.
4. Adicionar a origem HTTPS publicada a `ALLOWED_ORIGINS` em `wrangler.toml`. A lista atual e somente para origens locais/Capacitor.
5. Configurar Site URL e Redirect URLs no Supabase, incluindo dominio de producao.
6. Revisar politicas RLS, Storage privado, SMTP, custos, limites, backups e politica de retencao.
7. Rodar verificacoes de dependencia (`npm audit`) e os testes manuais ponta a ponta.
8. Publicar com `npm.cmd run deploy` e testar a URL publicada.

Nao considerar o app pronto para producao ate completar esses itens e confirmar que login, isolamento dos dados, upload privado, comparacao e exclusao funcionam.

## Android

Requer Android Studio, Android SDK e JDK 17. Depois de publicar o Worker, configurar `public/app-config.js` com `apiBaseUrl` HTTPS publico para o APK acessar o backend fora do navegador local.

```powershell
npm.cmd run android:add
npm.cmd run android:sync
npm.cmd run android:open
```

No Android Studio, gerar APK assinado para distribuicao. Nao distribuir APK de debug como versao de producao. Testar login, links de confirmacao, camera/galeria, upload, conexao e exclusao em dispositivo real.

## Fluxo principal para teste manual

1. Criar conta e entrar.
2. Criar um comodo.
3. Enviar tres fotos de referencia, uma por angulo.
4. Enviar tres fotos de checkout dos mesmos angulos.
5. Executar a comparacao, revisar o resultado e salvar a decisao humana.
6. Excluir foto e confirmar que a foto e analise associada foram removidas conforme esperado.
7. Conferir no Supabase se dados e arquivos estao vinculados ao usuario correto.

O `package.json` ainda nao define scripts de teste automatizado; ate serem criados, registrar validacoes como testes manuais. Objetos pequenos, ocultos, deslocados ou fora do enquadramento podem nao ser detectados. Nunca apresentar a analise como prova ou garantia de precisao.
