const MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      if (!cors["Access-Control-Allow-Origin"]) {
        return json({ error: "Origem não autorizada." }, 403);
      }
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === "/api/config" && request.method === "GET") {
      if (!cors["Access-Control-Allow-Origin"]) {
        return json({ error: "Origem não autorizada." }, 403);
      }
      if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
        return json({ error: "Configure SUPABASE_URL e SUPABASE_ANON_KEY no Worker." }, 503, cors);
      }
      return json({
        supabaseUrl: env.SUPABASE_URL,
        supabaseAnonKey: env.SUPABASE_ANON_KEY
      }, 200, cors);
    }

    if (url.pathname === "/api/compare" && request.method === "POST") {
      if (!cors["Access-Control-Allow-Origin"]) {
        return json({ error: "Origem não autorizada." }, 403);
      }
      return comparePhotos(request, env, cors);
    }

    return env.ASSETS.fetch(request);
  }
};

async function comparePhotos(request, env, cors) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return json({ error: "O backend ainda não está configurado." }, 503, cors);
  }
  if (!env.AI) {
    return json({ error: "O serviço de análise visual não está habilitado." }, 503, cors);
  }
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > MAX_IMAGE_BYTES * 1.5) {
    return json({ error: "A imagem de comparação excede o limite permitido." }, 413, cors);
  }

  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) {
    return json({ error: "Entre na sua conta antes de solicitar uma análise." }, 401, cors);
  }

  let authResponse;
  try {
    authResponse = await fetch(`${env.SUPABASE_URL.replace(/\/$/, "")}/auth/v1/user`, {
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: authorization
      }
    });
  } catch (error) {
    console.error("Supabase session validation failed:", error);
    return json({ error: "Não foi possível validar sua sessão. Confira a conexão e tente novamente." }, 502, cors);
  }
  if (!authResponse.ok) {
    return json({ error: "Sua sessão expirou. Entre novamente para continuar." }, 401, cors);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "A solicitação de análise está inválida." }, 400, cors);
  }

  if (typeof body.imageBase64 !== "string" || body.imageBase64.length > MAX_IMAGE_BYTES * 1.4) {
    return json({ error: "A imagem de comparação está ausente ou excede o limite permitido." }, 413, cors);
  }

  let image;
  try {
    const binary = atob(body.imageBase64);
    if (binary.length > MAX_IMAGE_BYTES) {
      return json({ error: "A imagem excede o limite de 6 MB." }, 413, cors);
    }
    image = Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return json({ error: "Não foi possível ler a imagem de comparação." }, 400, cors);
  }

  const prompt = [
    "Compare as duas metades da imagem de um mesmo cômodo.",
    "A metade esquerda está identificada como REFERÊNCIA (antes do check-in); a direita como CHECKOUT.",
    "Liste apenas objetos claramente visíveis na referência e aparentemente ausentes no checkout.",
    "Não conclua que algo está faltando se puder estar oculto, fora do enquadramento, movido ou encoberto.",
    "Se as fotos ou a iluminação impedirem comparação confiável, use status uncertain.",
    "Responda somente JSON válido, sem markdown, neste formato:",
    '{"status":"possible_missing|no_obvious_difference|uncertain","missing_items":["objeto"],"notes":"observação curta","confidence":"low|medium|high"}',
    "A análise é indicativa, não uma prova de perda."
  ].join(" ");

  try {
    const result = await env.AI.run(MODEL, {
      prompt,
      image,
      max_tokens: 300,
      temperature: 0
    });
    const analysis = parseAnalysis(result && result.response);
    if (!analysis) {
      console.error("Workers AI returned an invalid comparison response.");
      return json({ error: "A análise visual retornou uma resposta inválida. Tente novamente com fotos mais claras." }, 502, cors);
    }
    return json({ analysis }, 200, cors);
  } catch (error) {
    console.error("Workers AI comparison failed:", error);
    return json({ error: "Não foi possível concluir a análise visual. Confira a conexão e tente novamente." }, 502, cors);
  }
}

function parseAnalysis(response) {
  if (typeof response !== "string") {
    return null;
  }
  const firstBrace = response.indexOf("{");
  const lastBrace = response.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    return null;
  }

  let value;
  try {
    value = JSON.parse(response.slice(firstBrace, lastBrace + 1));
  } catch {
    return null;
  }

  const allowedStatuses = ["possible_missing", "no_obvious_difference", "uncertain"];
  const allowedConfidence = ["low", "medium", "high"];
  if (!allowedStatuses.includes(value.status) || !allowedConfidence.includes(value.confidence)) {
    return null;
  }
  if (!Array.isArray(value.missing_items) || !value.missing_items.every((item) => typeof item === "string")) {
    return null;
  }

  return {
    status: value.status,
    missing_items: value.missing_items.slice(0, 20).map((item) => item.slice(0, 120)),
    notes: typeof value.notes === "string" ? value.notes.slice(0, 500) : "",
    confidence: value.confidence
  };
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const requestUrl = new URL(request.url);
  const isLocalRequest = ["localhost", "127.0.0.1"].includes(requestUrl.hostname);
  const allowedOrigins = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
  if (!origin && isLocalRequest) {
    headers["Access-Control-Allow-Origin"] = "*";
  }
  if (origin && (allowedOrigins.includes(origin) || isLocalRequest)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function json(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers
    }
  });
}
