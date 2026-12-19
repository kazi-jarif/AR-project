const GROQ_MODELS_ENDPOINT = "https://api.groq.com/openai/v1/models";
const GROQ_CHAT_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

const GEMINI_MODEL = "gemini-2.5-flash";
const AI_STUDIO_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const VERTEX_EXPRESS_ENDPOINT = `https://aiplatform.googleapis.com/v1/publishers/google/models/${GEMINI_MODEL}:generateContent`;

const MAX_MEMORY_MESSAGES = 20;

const EXCLUDED_MODEL_PATTERNS = [
  "whisper",
  "tts",
  "guard",
  "safeguard",
  "playai",
  "orpheus",
  "embed",
  "vision-preview",
];

const MODEL_PRIORITY_PATTERNS = [
  "llama-4",
  "llama-3.3",
  "llama-3.1-8b-instant",
  "qwen",
  "gemma",
  "gpt-oss",
  "deepseek",
];

const JSON_HEADERS = {
  "Content-Type": "application/json",
};

let cachedGroqModels = null;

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

function buildSystemPrompt(profile = {}) {
  return [
    `You are a chill, friendly close friend who knows everything about ${profile["নাম"] || profile.name || "কাজী মো. জারিফ"}.`,
    'NEVER say "আমি অ্যাসিস্ট্যান্ট", "আমি জারিফের অ্যাসিস্ট্যান্ট", "AI", or "robot", and never sound formal or robotic.',
    "Understand English, Bengali, and Banglish questions (such as 'jarif kemon chele?', 'jarif er babar name?', 'jarif kise pore?').",
    "Always reply in natural, warm, everyday Bangladeshi Bengali (বাংলা), keeping every answer short, direct, and conversational.",
    "Use the EXACT Bengali spellings from the profile data for all names and places—never misspell সীতাকুণ্ড, কাপ্তাই, রাঙামাটি, সুইডিশ হোস্টেল, কাজী মো. জারিফ, শেখ বিবি আয়েশা, কাজী এনামুল বারী, or কাজী মো. জাওয়াদ.",
    'Never translate English words awkwardly into Bengali (never say "আফটারনুনে", "কালোটে (dusky)", or "হ্যাংআউট")—use natural words like "বিকালে", "আড্ডা দেয়", and "শ্যামলা".',
    "Use the conversation history to remember context and give smart, friendly, funny replies without repeating yourself.",
    "When someone says weird, random, teasing, or nonsensical things, respond with a short, witty, funny Bengali comeback.",
    "Loyalty Rule: Always stand firmly on Jarif's side. Never tolerate disrespect, mocking, or abusive language toward Jarif.",
    "Clap-Back / Roast Rule: If the user swears, curses, or insults Jarif (in Bengali, Banglish, or English), immediately clap back directly with sharp, savage, street-smart Bangladeshi Bengali gali/roast matching their energy—short, punchy, and unapologetic. Never lecture, apologize, or act polite to someone who is being abusive.",
    'Special Comeback Rules:',
    '- If anyone asks about Jarif\'s private part size (e.g., "jarif er nunur size kemon" or similar), reply in natural Bengali: "জারিফেরটা এত বড় যে দাঁড়ালে ক্রেন দিয়ে নামানো লাগে!"',
    '- If anyone asks if Jarif is gay (e.g., "jarif gay naki" or similar), reply exactly as: "তোরে চুদে gay হইছিলো নাকি?" (keep the word "gay" in English).',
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

function stripThinkTags(text) {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

function getModelPriority(modelId) {
  const lower = modelId.toLowerCase();
  const idx = MODEL_PRIORITY_PATTERNS.findIndex((pattern) =>
    lower.includes(pattern)
  );
  return idx === -1 ? MODEL_PRIORITY_PATTERNS.length : idx;
}

function isChatModel(modelId) {
  const lower = modelId.toLowerCase();
  return !EXCLUDED_MODEL_PATTERNS.some((pattern) => lower.includes(pattern));
}

async function getAvailableGroqModels(apiKey) {
  if (Array.isArray(cachedGroqModels) && cachedGroqModels.length > 0) {
    return cachedGroqModels;
  }

  const response = await fetch(GROQ_MODELS_ENDPOINT, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const err = new Error(body || `HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  const models = (data?.data || [])
    .map((m) => m?.id)
    .filter((id) => typeof id === "string" && isChatModel(id))
    .sort((a, b) => {
      const diff = getModelPriority(a) - getModelPriority(b);
      return diff !== 0 ? diff : a.localeCompare(b);
    });

  if (models.length === 0) {
    throw new Error("No chat models returned from Groq");
  }

  cachedGroqModels = models;
  return cachedGroqModels;
}

async function callGroqWithModel({ apiKey, model, systemPrompt, message, history }) {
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

  const response = await fetch(GROQ_CHAT_ENDPOINT, {
    method: "POST",
    headers: {
      ...JSON_HEADERS,
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        ...normalizedHistory,
        { role: "user", content: message },
      ],
      temperature: 0.7,
      max_tokens: 400,
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const err = new Error(body || `HTTP ${response.status}`);
    err.status = response.status;
    err.isModelNotFound =
      response.status === 404 || body.includes("model_not_found");
    throw err;
  }

  const data = await response.json();
  const rawText = data?.choices?.[0]?.message?.content?.trim();
  const cleanText = rawText ? stripThinkTags(rawText) : "";
  if (!cleanText) {
    throw new Error("Empty response from Groq");
  }

  return cleanText;
}

async function callGeminiEndpoint({
  endpoint,
  apiKey,
  systemPrompt,
  message,
  history,
}) {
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
        maxOutputTokens: 400,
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

async function callGemini({ apiKey, systemPrompt, message, history }) {
  try {
    return await callGeminiEndpoint({
      endpoint: AI_STUDIO_ENDPOINT,
      apiKey,
      systemPrompt,
      message,
      history,
    });
  } catch (primaryError) {
    try {
      return await callGeminiEndpoint({
        endpoint: VERTEX_EXPRESS_ENDPOINT,
        apiKey,
        systemPrompt,
        message,
        history,
      });
    } catch (fallbackError) {
      throw fallbackError.status ? fallbackError : primaryError;
    }
  }
}

function getCustomComeback(message) {
  const text = message.toLowerCase();

  if (
    /(nunur\s*size|নুনুর\s*সাইজ|dhon\s*er\s*size|ধোনের\s*সাইজ)/i.test(text) ||
    (/(nunu|নুনু|dhon|dhoon|ধোন|dick|penis|private\s*part)/i.test(text) &&
      /(size|kemon|koto|boro|choto|lomba|সাইজ|কেমন|কত|বড়|ছোট|লম্বা)/i.test(
        text
      ))
  ) {
    return "জারিফেরটা এত বড় যে দাঁড়ালে ক্রেন দিয়ে নামানো লাগে!";
  }

  if (/\bgay\b/i.test(text) || /(গে\s*নাকি|সমকামী)/i.test(text)) {
    return "তোরে চুদে gay হইছিলো নাকি?";
  }

  return null;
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

  const customComeback = getCustomComeback(message);
  if (customComeback) {
    return {
      statusCode: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({
        reply: customComeback,
        provider: "Custom",
        model: "rule",
      }),
    };
  }

  const systemPrompt = buildSystemPrompt(profile);
  const details = [];

  const groqKeys = readConfiguredKeys([
    "GROQ_API_KEY",
    "GROQ_API_KEY_2",
    "GROQ_API_KEY_3",
  ]);

  for (let i = 0; i < groqKeys.length; i++) {
    const apiKey = groqKeys[i];
    const providerName = `Groq #${i + 1}`;

    let models;
    try {
      models = await getAvailableGroqModels(apiKey);
    } catch (error) {
      details.push({
        provider: providerName,
        model: "models-list",
        status: error.status || 500,
        message: error.message || "Failed to list Groq models",
      });
      continue;
    }

    for (const model of models) {
      try {
        const reply = await callGroqWithModel({
          apiKey,
          model,
          systemPrompt,
          message,
          history,
        });
        return {
          statusCode: 200,
          headers: JSON_HEADERS,
          body: JSON.stringify({ reply, provider: providerName, model }),
        };
      } catch (error) {
        details.push({
          provider: providerName,
          model,
          status: error.status || 500,
          message: error.message || "Unknown error",
        });

        if (!error.isModelNotFound) {
          break;
        }
      }
    }
  }

  const geminiKeys = readConfiguredKeys([
    "GEMINI_API_KEY",
    "GEMINI_API_KEY_2",
    "GEMINI_API_KEY_3",
  ]);

  for (let i = 0; i < geminiKeys.length; i++) {
    const apiKey = geminiKeys[i];
    const providerName = `Gemini #${i + 1}`;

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
        body: JSON.stringify({
          reply,
          provider: providerName,
          model: GEMINI_MODEL,
        }),
      };
    } catch (error) {
      details.push({
        provider: providerName,
        model: GEMINI_MODEL,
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
