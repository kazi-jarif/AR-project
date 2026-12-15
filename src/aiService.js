const GEMINI_MODEL = "gemini-2.5-flash";
const AI_STUDIO_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const VERTEX_EXPRESS_ENDPOINT = `https://aiplatform.googleapis.com/v1/publishers/google/models/${GEMINI_MODEL}:generateContent`;

const GROQ_MODEL = "llama-3.3-70b-versatile";
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

const MAX_MEMORY_MESSAGES = 20;
const NETWORK_FALLBACK_REPLY =
  "নেটওয়ার্কে একটু সমস্যা হচ্ছে, একটু পর আবার মেসেজ দাও!";

let profilePromise = null;

export function loadProfile() {
  if (!profilePromise) {
    profilePromise = fetch("/profile.json")
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Failed to load profile.json (${res.status})`);
        }
        return res.json();
      })
      .catch((error) => {
        console.error("[aiService] Failed to load /profile.json:", error);
        return { name: "Kazi Md Jarif" };
      });
  }
  return profilePromise;
}

function buildSystemPrompt(profile) {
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

function isConfiguredKey(key) {
  const trimmed = key?.trim();
  if (!trimmed) return false;
  return !/^your_.*key.*_here$/i.test(trimmed);
}

function getGeminiKeys() {
  const rawKeys = [
    import.meta.env.VITE_GEMINI_API_KEY,
    import.meta.env.VITE_GEMINI_API_KEY_2,
    import.meta.env.VITE_GEMINI_API_KEY_3,
    import.meta.env.VITE_GEMINI_API_KEY_4,
    import.meta.env.VITE_GEMINI_API_KEY_5,
  ];

  return rawKeys
    .map((key) => key?.trim())
    .filter((key) => isConfiguredKey(key));
}

function getGeminiEndpoint(apiKey) {
  return apiKey.startsWith("AQ.")
    ? VERTEX_EXPRESS_ENDPOINT
    : AI_STUDIO_ENDPOINT;
}

async function callGemini({ apiKey, systemPrompt, userMessage, history }) {
  const recentHistory = history.slice(-MAX_MEMORY_MESSAGES).map((item) => ({
    role: item.role === "assistant" ? "model" : "user",
    parts: [{ text: item.text }],
  }));

  const endpoint = getGeminiEndpoint(apiKey);
  const response = await fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [
        ...recentHistory,
        { role: "user", parts: [{ text: userMessage }] },
      ],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 250,
      },
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    console.error(`[aiService] Gemini HTTP ${response.status}:`, errorBody);
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    console.error("[aiService] Gemini returned an empty response:", data);
    throw new Error("Empty response");
  }

  return text;
}

async function callGroq({ apiKey, systemPrompt, userMessage, history }) {
  const recentHistory = history.slice(-MAX_MEMORY_MESSAGES).map((item) => ({
    role: item.role === "assistant" ? "assistant" : "user",
    content: item.text,
  }));

  const response = await fetch(GROQ_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        ...recentHistory,
        { role: "user", content: userMessage },
      ],
      temperature: 0.7,
      max_tokens: 250,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    console.error(`[aiService] Groq HTTP ${response.status}:`, errorBody);
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    console.error("[aiService] Groq returned an empty response:", data);
    throw new Error("Empty response");
  }

  return text;
}

export async function askAssistant(userMessage, history = []) {
  const profile = await loadProfile();
  const systemPrompt = buildSystemPrompt(profile);

  const priorHistory =
    history.length > 0 &&
    history[history.length - 1].role === "user" &&
    history[history.length - 1].text === userMessage
      ? history.slice(0, -1)
      : history;

  const geminiKeys = getGeminiKeys();
  for (let index = 0; index < geminiKeys.length; index++) {
    const apiKey = geminiKeys[index];
    try {
      return await callGemini({
        apiKey,
        systemPrompt,
        userMessage,
        history: priorHistory,
      });
    } catch (error) {
      console.warn(
        `[aiService] Gemini key #${index + 1} failed (${error?.message || error}), trying next key.`
      );
    }
  }

  const groqKey = import.meta.env.VITE_GROQ_API_KEY?.trim();
  if (isConfiguredKey(groqKey)) {
    try {
      return await callGroq({
        apiKey: groqKey,
        systemPrompt,
        userMessage,
        history: priorHistory,
      });
    } catch (error) {
      console.warn(
        `[aiService] Groq backup failed (${error?.message || error}).`
      );
    }
  }

  return NETWORK_FALLBACK_REPLY;
}

loadProfile();
