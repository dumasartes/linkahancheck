# LinkahanCheck

## Objetivo
Aplicativo mobile-first para ajudar a verificar itens de um imóvel alugado após o checkout do hóspede, usando a câmera do celular e reconhecimento óptico. Os resultados do reconhecimento devem apoiar a conferência, não substituir a validação humana.

## Stack
- HTML, CSS e JavaScript puro (ES modules).
- Supabase para os serviços de backend necessários.
- Cloudflare para hospedagem e funções de borda, conforme necessário.

## Estrutura sugerida
```text
/
├── index.html
├── assets/
├── src/
│   ├── css/
│   └── js/
│       ├── app.js
│       ├── camera.js
│       └── supabase.js
├── functions/              # Funções Cloudflare, se necessárias
├── supabase/
│   └── migrations/
└── wrangler.toml
```

## Regras do projeto
- Priorizar experiência mobile, acessibilidade e compatibilidade com navegadores atuais.
- Manter o código simples, modular e sem frameworks de frontend.
- Solicitar permissão antes de acessar a câmera; explicar o uso e o armazenamento das imagens.
- Tratar dados reconhecidos como sugestões e permitir conferência/correção pela pessoa usuária.
- Nunca incluir segredos no código do cliente; usar variáveis de ambiente e segredos do Cloudflare.
- Versionar alterações de banco em `supabase/migrations/` e não armazenar imagens sem necessidade e consentimento.
