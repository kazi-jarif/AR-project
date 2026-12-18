const GROQ_MODEL = "llama-3.3-70b-versatile";
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

const GEMINI_MODEL = "gemini-2.5-flash";
const AI_STUDIO_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const VERTEX_EXPRESS_ENDPOINT = `https://aiplatform.googleapis.com/v1/publishers/google/models/${GEMINI_MODEL}:generateContent`;

const MAX_MEMORY_MESSAGES = 20;

const JSON_HEADERS = {
  "Content-Type": "application/json",
};

function isConfiguredKey(key) {
  const trimmed = key?.trim();
  if (!trimmed) return false;
  return !/^your_.*key.*_here$/i.test(trimmed);
}

function readConfiguredKeys(envNames) {
  return envNames
    .map((name) => process.env[name]?.trim())
    .filter((key) => isConfiguredKey(key));
}

function getGeminiEndpoint(apiKey) {
  return apiKey.startsWith("AQ.")
    ? VERTEX_EXPRESS_ENDPOINT
    : AI_STUDIO_ENDPOINT;
}

function buildSystemPrompt(profile = {}) {
  return [
    `You are a chill, friendly close friend who knows everything about ${profile.name || "Kazi Md Jarif"}.`,
    'NEVER say "আমি অ্যাসিস্ট্যান্ট", "আমি জারিফের অ্যাসিস্ট্যান্ট", "AI", or "robot", and never sound formal or robotic.',
    "Understand English, Bengali, and Banglish questions (such as 'jarif kemon chele?', 'jarif er babar name?', 'jarif kise pore?').",
    "Always reply in natural, warm, casual Bengali (বাংলা), keeping every answer short, direct, and conversational.",
    "Use the conversation history to remember context and give smart, friendly, funny replies without repeating yourself.",
    "Use all details from Jarif's profile below accurately.",
    "When someone says weird, random, teasing, or nonsensical things, respond with a short, witty, funny Bengali comeback.",
    "",
    "Jarif's Profile Data:",
    JSON.stringify(profile, null, 2),
  ].join("\n");
}

function getPriorHistory(history, currentMessage) {
  if (!Array.isArray(history) || history.length === 0) return [];
  const last = history[history.length - 1];
  const lastText = (last?.text ?? last?.content ?? "").trim();
  const trimmedHistory =
    last?.role === "user" && lastText === currentMessage
      ? history.slice(0, -1)
      : history;

  return trimmedHistory.slice(-MAX_MEMORY_MESSAGES);
}

async function callGroq({ apiKey, systemPrompt, message, history }) {
  const normalizedHistory = getPriorHistory(history, message)
    .map((item) => {
      const text = (item?.text ?? item?.content ?? "").trim();
      if (!text) return null;
      const role =
        item?.role === "model" || item?.role === "assistant"
          ? "assistant"
          : "user";
      return { role, content: text };
    })
    .filter(Boolean);

  const response = await fetch(GROQ_ENDPOINT, {
    method: "POST",
    headers: {
      ...JSON_HEADERS,
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        ...normalizedHistory,
        { role: "user", content: message },
      ],
      temperature: 0.7,
      max_tokens: 250,
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const err = new Error(body || `HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error("Empty response from Groq");
  }

  return text;
}

async function callGemini({ apiKey, systemPrompt, message, history }) {
  const normalizedHistory = getPriorHistory(history, message)
    .map((item) => {
      const text = (item?.text ?? item?.content ?? "").trim();
      if (!text) return null;
      const role =
        item?.role === "assistant" || item?.role === "model"
          ? "model"
          : "user";
      return { role, parts: [{ text }] };
    })
    .filter(Boolean);

  const endpoint = getGeminiEndpoint(apiKey);
  const response = await fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [
        ...normalizedHistory,
        { role: "user", parts: [{ text: message }] },
      ],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 250,
      },
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const err = new Error(body || `HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error("Empty response from Gemini");
  }

  return text;
}

function buildProviderQueue() {
  const groqKeys = readConfiguredKeys([
    "GROQ_API_KEY",
    "GROQ_API_KEY_2",
    "GROQ_API_KEY_3",
  ]);
  const geminiKeys = readConfiguredKeys([
    "GEMINI_API_KEY",
    "GEMINI_API_KEY_2",
    "GEMINI_API_KEY_3",
  ]);

  return [
    ...groqKeys.map((apiKey, index) => ({
      name: `Groq #${index + 1}`,
      apiKey,
      request: callGroq,
    })),
    ...geminiKeys.map((apiKey, index) => ({
      name: `Gemini #${index + 1}`,
      apiKey,
      request: callGemini,
    })),
  ];
}

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: "Method Not Allowed" }),
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(event.body || "{}");
  } catch {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: "Invalid JSON body" }),
    };
  }

  const message = parsed.message?.trim();
  const history = Array.isArray(parsed.history) ? parsed.history : [];
  const profile =
    parsed.profile && typeof parsed.profile === "object" ? parsed.profile : {};

  if (!message) {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: "Message is required" }),
    };
  }

  const systemPrompt = buildSystemPrompt(profile);
  const providers = buildProviderQueue();
  const details = [];

  for (const provider of providers) {
    try {
      const reply = await provider.request({
        apiKey: provider.apiKey,
        systemPrompt,
        message,
        history,
      });
      return {
        statusCode: 200,
        headers: JSON_HEADERS,
        body: JSON.stringify({ reply, provider: provider.name }),
      };
    } catch (error) {
      details.push({
        provider: provider.name,
        status: error.status || 500,
        message: error.message || "Unknown error",
      });
    }
  }

  if (details.length === 0) {
    details.push({
      provider: "Config",
      status: 500,
      message: "No configured API keys found in environment variables.",
    });
  }

  return {
    statusCode: 502,
    headers: JSON_HEADERS,
    body: JSON.stringify({
      error: "All providers failed",
      details,
    }),
  };
}
