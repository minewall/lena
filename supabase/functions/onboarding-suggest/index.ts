// ============================================================================
// onboarding-suggest — "Lena entrevista o dono". A partir de uma descrição
// livre do negócio (+ segmento), o Claude devolve um RASCUNHO estruturado
// (horário, tom, 3-6 serviços com preço/duração) que o wizard /comecar
// pré-preenche para o dono revisar. Não escreve no banco: só computa.
//
// Body: { segment: string, name?: string, description: string }
// Headers: Authorization: Bearer <user_jwt> (Supabase injeta via
// supabase.functions.invoke). Validamos só que o chamador está logado.
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.47.0";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MODEL = "claude-sonnet-4-6";

const SETUP_TOOL = {
  name: "montar_setup",
  description:
    "Devolve um rascunho de configuração inicial do negócio para a Lena começar a atender.",
  input_schema: {
    type: "object",
    properties: {
      hours: {
        type: "string",
        description:
          "Horário de funcionamento em uma frase curta e natural em pt-BR (ex.: 'segunda a sexta, das 9h às 19h; sábado até 13h'). Vazio se não der pra inferir.",
      },
      promo: {
        type: "string",
        description: "Promoção atual mencionada na descrição. Vazio se não houver. Não invente.",
      },
      tone: {
        type: "string",
        enum: ["Acolhedor", "Profissional", "Descontraído"],
        description: "O tom de voz que mais combina com este negócio.",
      },
      services: {
        type: "array",
        description:
          "De 3 a 6 serviços ou itens que o negócio oferece, inferidos da descrição e do segmento, com preços e durações típicos do mercado brasileiro.",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "Nome curto do serviço." },
            price_cents: {
              type: "integer",
              description: "Preço típico em centavos (ex.: 6000 = R$60). Omita se realmente não souber.",
            },
            duration_min: {
              type: "integer",
              description: "Duração típica em minutos. Omita se não se aplica.",
            },
          },
          required: ["name"],
        },
      },
    },
    required: ["tone", "services"],
  },
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return json({ error: "missing bearer token" }, 401);
  }

  // valida só que o chamador está autenticado (não lê/escreve dados do tenant)
  const userClient = createClient(SUPABASE_URL, SERVICE_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return json({ error: "invalid token" }, 401);
  }

  let body: { segment?: string; name?: string; description?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const segment = (body.segment ?? "outro").trim();
  const name = (body.name ?? "").trim();
  const description = (body.description ?? "").trim();
  if (description.length < 3) {
    return json({ error: "description required" }, 400);
  }
  if (description.length > 2000) {
    return json({ error: "description too long" }, 400);
  }

  const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!anthropicKey) return json({ error: "ai not configured" }, 500);

  const system =
    `Você ajuda donos de pequenos negócios brasileiros a configurar a Lena, a recepcionista virtual com IA deles. ` +
    `A partir da descrição do dono, monte um rascunho realista da operação usando a ferramenta montar_setup. ` +
    `Infira de 3 a 6 serviços coerentes com o segmento e a descrição, com preços e durações típicos do mercado brasileiro (preço em centavos). ` +
    `Escolha o tom que mais combina. Não invente promoção que não foi mencionada. Seja específico e realista, não genérico.`;

  const userMsg =
    `Segmento: ${segment}.` +
    (name ? ` Nome do negócio: ${name}.` : "") +
    `\n\nDescrição do dono:\n${description}`;

  let resp: Response;
  try {
    resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": anthropicKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1024,
        system,
        messages: [{ role: "user", content: userMsg }],
        tools: [SETUP_TOOL],
        tool_choice: { type: "tool", name: "montar_setup" },
      }),
    });
  } catch (e) {
    return json({ error: `ai request failed: ${(e as Error).message}` }, 502);
  }

  if (!resp.ok) {
    console.error(`anthropic ${resp.status}: ${await resp.text()}`);
    return json({ error: "ai error" }, 502);
  }

  const data = (await resp.json()) as {
    content?: { type: string; name?: string; input?: unknown }[];
  };
  const toolBlock = (data.content ?? []).find(
    (b) => b.type === "tool_use" && b.name === "montar_setup",
  );
  if (!toolBlock?.input) {
    return json({ error: "no suggestion" }, 502);
  }

  return json({ ok: true, suggestion: toolBlock.input });
});
