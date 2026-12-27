# LinkahanCheck

MVP mobile-first para fotografar os cômodos antes do check-in e comparar essas referências com fotos feitas após o checkout. A análise sugere possíveis diferenças; a decisão final é sempre humana.

## Preparar os serviços

1. Crie um projeto Supabase. Em **Authentication**, habilite acesso por e-mail e senha. Em **URL Configuration**, use a URL HTTPS publicada como `Site URL`; inclua `https://localhost/**` nas URLs de redirecionamento. Se a confirmação de e-mail estiver ativa, confirme a conta no link enviado e depois entre novamente no APK.
2. Execute `supabase/migrations/202612260001_initial_inventory.sql` no SQL Editor do projeto. Isso cria tabelas com RLS e o bucket privado de fotos.
3. Configure a URL do projeto e a chave `anon` no arquivo local `.dev.vars` (copie `.dev.vars.example`). Não coloque a chave `service_role` no aplicativo.
4. No Cloudflare, habilite Workers AI e configure as mesmas variáveis como secrets:

   ```powershell
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   ```

5. Antes da primeira análise, aceite a licença do modelo `@cf/meta/llama-3.2-11b-vision-instruct` na conta Cloudflare conforme a [documentação do modelo](https://developers.cloudflare.com/workers-ai/models/llama-3.2-11b-vision-instruct/).
6. Adicione a origem web publicada à variável `ALLOWED_ORIGINS` em `wrangler.toml`, se for diferente das origens locais e `https://localhost` usadas pelo Capacitor.

## Executar e publicar

Requer Node.js 20 ou superior. Instale dependências e inicie o Worker com os arquivos estáticos:

```powershell
npm install
npm run dev
```

O desenvolvimento local usa `http://localhost:8787`. Para publicar o site e o Worker na Cloudflare:

```powershell
npm run deploy
```

## Gerar o APK Android

Requer Android Studio, Android SDK e JDK 17. Após publicar o Worker, edite `public/app-config.js` e defina `apiBaseUrl` como a URL HTTPS publicada. Essa alteração permite ao APK acessar o backend Cloudflare fora do navegador local.

```powershell
npm run android:add
npm run android:sync
npm run android:open
```

No Android Studio, use **Build > Generate Signed Bundle / APK > APK** para gerar um APK instalável. Não distribua um APK de debug como versão de produção.

## Uso

- Crie uma conta e adicione um cômodo.
- Na aba **Antes do check-in**, tire três fotos de ângulos diferentes.
- Na aba **Após o checkout**, repita esses ângulos e toque em **Comparar fotos**.
- Confira as imagens originais e registre se cada possível ausência foi confirmada, não confirmada ou revisada. Itens pequenos, ocultos ou fora do enquadramento podem não ser identificados.
- Use **Excluir foto** para remover uma captura e sua análise associada quando não precisar mais mantê-las.

As fotos de referência e checkout são armazenadas no bucket privado do Supabase. A imagem composta enviada para análise é mantida apenas em memória durante a solicitação pelo Worker.
