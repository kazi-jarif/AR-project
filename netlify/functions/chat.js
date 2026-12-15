const GEMINI_MODEL = "gemini-2.5-flash";
const AI_STUDIO_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const VERTEX_EXPRESS_ENDPOINT = `https://aiplatform.googleapis.com/v1/publishers/google/models/${GEMINI_MODEL}:generateContent`;

const GROQ_MODEL = "llama-3.3-70b-versatile";
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

const MAX_MEMORY_MESSAGES = 20;

const JSON_HEADERS = {
  "Content-Type": "application/json",
};

function isConfiguredKey(key) {
  const trimmed = key?.trim();
  if (!trimmed) return false;
  return !/^your_.*key.*_here$/i.test(trimmed);
}

function getGeminiKeys() {
  return [
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GEMINI_API_KEY_2,
    process.env.VITE_GEMINI_API_KEY_3,
    process.env.VITE_GEMINI_API_KEY_4,
    process.env.VITE_GEMINI_API_KEY_5,
  ]
    .map((key) => key?.trim())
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

async function callGemini({ apiKey, systemPrompt, message, history }) {
  const recentHistory = history.slice(-MAX_MEMORY_MESSAGES).map((item) => ({
    role: item.role === "assistant" ? "model" : "user",
    parts: [{ text: item.text }],
  }));

  const endpoint = getGeminiEndpoint(apiKey);
  const response = await fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [
        ...recentHistory,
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

async function callGroq({ apiKey, systemPrompt, message, history }) {
  const recentHistory = history.slice(-MAX_MEMORY_MESSAGES).map((item) => ({
    role: item.role === "assistant" ? "assistant" : "user",
    content: item.text,
  }));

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
        ...recentHistory,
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
  const profile = parsed.profile && typeof parsed.profile === "object"
    ? parsed.profile
    : {};

  if (!message) {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: "Message is required" }),
    };
  }

  const systemPrompt = buildSystemPrompt(profile);
  const failures = [];

  const geminiKeys = getGeminiKeys();
  for (let i = 0; i < geminiKeys.length; i++) {
    const apiKey = geminiKeys[i];
    try {
      const reply = await callGemini({
        apiKey,
        systemPrompt,
        message,
        history,
      });
      return {
        statusCode: 200,
        headers: JSON_HEADERS,
        body: JSON.stringify({ reply }),
      };
    } catch (error) {
      failures.push({
        provider: `Gemini #${i + 1}`,
        status: error.status || 500,
        message: error.message || "Unknown error",
      });
    }
  }

  const groqKey = process.env.VITE_GROQ_API_KEY?.trim();
  if (isConfiguredKey(groqKey)) {
    try {
      const reply = await callGroq({
        apiKey: groqKey,
        systemPrompt,
        message,
        history,
      });
      return {
        statusCode: 200,
        headers: JSON_HEADERS,
        body: JSON.stringify({ reply }),
      };
    } catch (error) {
      failures.push({
        provider: "Groq",
        status: error.status || 500,
        message: error.message || "Unknown error",
      });
    }
  }

  if (failures.length === 0) {
    failures.push({
      provider: "Config",
      status: 500,
      message: "No configured API keys found in environment variables.",
    });
  }

  return {
    statusCode: 502,
    headers: JSON_HEADERS,
    body: JSON.stringify({
      error: "All AI providers failed",
      details: failures,
    }),
  };
}
