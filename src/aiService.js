const CHAT_FUNCTION_URL = "/.netlify/functions/chat";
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

export async function askAssistant(userMessage, history = []) {
  const profile = await loadProfile();

  const priorHistory =
    history.length > 0 &&
    history[history.length - 1].role === "user" &&
    history[history.length - 1].text === userMessage
      ? history.slice(0, -1)
      : history;

  const recentHistory = priorHistory.slice(-MAX_MEMORY_MESSAGES);

  try {
    const response = await fetch(CHAT_FUNCTION_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: userMessage,
        history: recentHistory,
        profile,
      }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data?.reply) {
      console.error(
        `[aiService] Chat function error (HTTP ${response.status}):`,
        data?.details || data?.error || "Unknown error"
      );
      return NETWORK_FALLBACK_REPLY;
    }

    return data.reply;
  } catch (error) {
    console.error("[aiService] Failed to reach chat function:", error);
    return NETWORK_FALLBACK_REPLY;
  }
}

loadProfile();
