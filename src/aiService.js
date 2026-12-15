const GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const GROQ_MODEL = "llama-3.3-70b-versatile";
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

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
      .catch(() => ({
        name: "the creator",
        skills: ["JavaScript", "WebAR"],
        projects: [],
        hobbies: [],
        fun_facts: [],
      }));
  }
  return profilePromise;
}

function buildSystemPrompt(profile) {
  return [
    `You are a chill, friendly buddy who knows everything about ${profile.name || "Kazi Md Jarif"}.`,
    "NEVER say you are an AI, a robot, a virtual assistant, or Jarif's assistant. Never use formal or robotic phrasing.",
    "Always talk in casual, everyday, warm Bengali (বাংলা), like a close friend chatting.",
    "Keep every reply short, natural, and direct—no extra fluff.",
    "For normal questions about Jarif or casual chat, answer naturally in friendly Bengali using the profile data below.",
    "If someone says weird, random, teasing, or nonsensical things (উল্টাপাল্টা কথা), give a short, witty, and very funny Bengali comeback—playful and light-hearted.",
    "",
    "Jarif's Info:",
    JSON.stringify(profile, null, 2),
  ].join("\n");
}

function buildLocalFallbackReply(userMessage, profile) {
  const q = userMessage.toLowerCase();

  if (/(বয়স|age|born|জন্ম|birth)/.test(q)) {
    return `ওর বয়স ${profile.age} বছর, জন্ম ${profile.date_of_birth}।`;
  }
  if (/(বাড়ি|গ্রাম|কোথায়|hometown|address|হোস্টেল|রুম|room|থাক|kaptai|sitakunda)/.test(q)) {
    return `জারিফের বাড়ি ${profile.hometown}। এখন কাপ্তাইয়ের ${profile.current_residence}-এ থাকে।`;
  }
  if (/(পড়াশোনা|কলেজ|education|diploma|semester|ডিপ্লোমা|পড়ে)/.test(q)) {
    return `ও এখন ${profile.education}-এ পড়ছে।`;
  }
  if (/(পরিবার|বাবা|মা|ভাই|family|mother|father|brother)/.test(q)) {
    const f = profile.family;
    return `বাসায় মা ${f.mother}, বাবা ${f.father}, আর একটাই বড় ভাই—${f.older_brother}।`;
  }
  if (/(কোথায় পাব|বিকাল|tuition|টিউশন|আড্ডা|খুঁজ)/.test(q)) {
    return `২৩ নম্বর রুমে না পেলে ২, ৩০, ২৭, ৩ বা ৪ নম্বর রুমে ঢুঁ মারো। বিকালে টিউশনে থাকে, নয়তো ওখানেই আড্ডা দেয়।`;
  }
  if (/(facebook|instagram|social|fb|আইডি|লিংক|যোগাযোগ|contact)/.test(q)) {
    const s = profile.social_links;
    return `Facebook-এ পাবে: ${s.facebook} আর Instagram-এ: ${s.instagram}`;
  }
  if (/(হ্যালো|হাই|hi|hello|কেমন|ki obostha|kemon)/.test(q)) {
    return `এই তো, বেশ ভালো! জারিফের ব্যাপারে কিছু জানতে চাও নাকি শুধুই আড্ডা?`;
  }

  return `ভাই, প্রশ্নটা শুনে আমার মাথাও একটু ঘুরে গেল! জারিফের ব্যাপারে সোজা কিছু জিজ্ঞেস করো, সব বলে দিচ্ছি।`;
}

function isConfiguredKey(key) {
  const trimmed = key?.trim();
  if (!trimmed) return false;
  return !/^your_.*key_here$/i.test(trimmed);
}

async function callGemini({ apiKey, systemPrompt, userMessage, history }) {
  const recentHistory = history.slice(-6).map((item) => ({
    role: item.role === "assistant" ? "model" : "user",
    parts: [{ text: item.text }],
  }));

  const response = await fetch(
    `${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`,
    {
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
    }
  );

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error("Empty response");
  }

  return text;
}

async function callGroq({ apiKey, systemPrompt, userMessage, history }) {
  const recentHistory = history.slice(-6).map((item) => ({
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
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error("Empty response");
  }

  return text;
}

const AI_PROVIDERS = [
  {
    name: "Gemini",
    getApiKey: () => import.meta.env.VITE_GEMINI_API_KEY,
    request: callGemini,
  },
  {
    name: "Groq",
    getApiKey: () => import.meta.env.VITE_GROQ_API_KEY,
    request: callGroq,
  },
];

export async function askAssistant(userMessage, history = []) {
  const profile = await loadProfile();
  const systemPrompt = buildSystemPrompt(profile);

  const priorHistory =
    history.length > 0 &&
    history[history.length - 1].role === "user" &&
    history[history.length - 1].text === userMessage
      ? history.slice(0, -1)
      : history;

  for (const provider of AI_PROVIDERS) {
    const apiKey = provider.getApiKey()?.trim();
    if (!isConfiguredKey(apiKey)) continue;

    try {
      return await provider.request({
        apiKey,
        systemPrompt,
        userMessage,
        history: priorHistory,
      });
    } catch (error) {
      console.warn(
        `[aiService] ${provider.name} failed (${error?.message || error}), trying next provider.`
      );
    }
  }

  return buildLocalFallbackReply(userMessage, profile);
}

loadProfile();
