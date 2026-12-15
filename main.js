import {
  initARScene,
  setGalleryVisible,
  setTalking,
} from "./src/arScene.js";
import { askAssistant } from "./src/aiService.js";
import {
  createSpeechRecognizer,
  isSpeechRecognitionSupported,
} from "./src/voiceService.js";

const arViewport = document.getElementById("ar-viewport");
const cameraFeed = document.getElementById("camera-feed");
const startOverlay = document.getElementById("start-overlay");
const startButton = document.getElementById("start-ar-btn");
const statusMessage = document.getElementById("status-message");

const chatPanel = document.getElementById("chat-panel");
const chatHeader = chatPanel.querySelector(".chat-header");
const langToggleBtn = document.getElementById("lang-toggle-btn");
const chatToggleBtn = document.getElementById("chat-toggle-btn");
const chatMessages = document.getElementById("chat-messages");
const chatTyping = document.getElementById("chat-typing");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatMicBtn = document.getElementById("chat-mic-btn");
const chatSendBtn = document.getElementById("chat-send-btn");

const PRIMARY_CONSTRAINTS = {
  video: { facingMode: "environment" },
  audio: false,
};

const FALLBACK_CONSTRAINTS = {
  video: true,
  audio: false,
};

let activeStream = null;
let isSending = false;
let voiceLang = "en-US";
let talkingTimeoutId = null;
let speechRecognizer = null;
const chatHistory = [];

function hideOverlay() {
  startOverlay.classList.add("is-hidden");
  startOverlay.setAttribute("aria-hidden", "true");
}

function showStatus(message) {
  statusMessage.textContent = message;
  statusMessage.hidden = false;
}

function hideStatus() {
  statusMessage.hidden = true;
  statusMessage.textContent = "";
}

function stopActiveStream() {
  if (!activeStream) return;
  for (const track of activeStream.getTracks()) {
    track.stop();
  }
  activeStream = null;
}

function getFallbackMessage(error) {
  if (!window.isSecureContext) {
    return "Camera requires HTTPS or localhost. Fallback view active.";
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return "Camera API unavailable. Fallback view active.";
  }

  switch (error?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Camera permission denied. Fallback view active.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No camera detected. Fallback view active.";
    case "NotReadableError":
    case "TrackStartError":
      return "Camera is busy or unavailable. Fallback view active.";
    default:
      return "Unable to start camera. Fallback view active.";
  }
}

async function requestCameraStream() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("MediaDevicesUnavailable");
  }

  try {
    return await navigator.mediaDevices.getUserMedia(PRIMARY_CONSTRAINTS);
  } catch (error) {
    if (error?.name === "OverconstrainedError") {
      return navigator.mediaDevices.getUserMedia(FALLBACK_CONSTRAINTS);
    }
    throw error;
  }
}

async function attachCameraStream(stream) {
  stopActiveStream();
  activeStream = stream;
  cameraFeed.srcObject = stream;
  await cameraFeed.play();
  cameraFeed.classList.add("is-active");
}

function appendChatMessage(role, text) {
  const bubble = document.createElement("div");
  bubble.className = `chat-bubble ${role}`;
  bubble.textContent = text;
  chatMessages.appendChild(bubble);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function clearTalkingTimer() {
  if (talkingTimeoutId) {
    clearTimeout(talkingTimeoutId);
    talkingTimeoutId = null;
  }
}

function pulseRobotTalking(durationMs = 2200) {
  clearTalkingTimer();
  setTalking(true);
  talkingTimeoutId = setTimeout(() => {
    setTalking(false);
    talkingTimeoutId = null;
  }, durationMs);
}

function toggleLanguage(event) {
  event.stopPropagation();
  voiceLang = voiceLang === "en-US" ? "bn-BD" : "en-US";
  const isBengali = voiceLang === "bn-BD";
  langToggleBtn.textContent = isBengali ? "BN" : "EN";
  langToggleBtn.setAttribute(
    "aria-label",
    isBengali
      ? "Switch voice language to English"
      : "Switch voice language to Bengali"
  );
}

function setChatExpanded(expanded) {
  chatPanel.classList.toggle("is-minimized", !expanded);
  chatToggleBtn.textContent = expanded ? "–" : "+";
  chatToggleBtn.setAttribute("aria-expanded", String(expanded));
  chatToggleBtn.setAttribute(
    "aria-label",
    expanded ? "Minimize chat" : "Open chat"
  );
  setGalleryVisible(!expanded);
}

function toggleChatPanel(event) {
  event?.stopPropagation();
  const isMinimized = chatPanel.classList.contains("is-minimized");
  setChatExpanded(isMinimized);
}

async function submitChatMessage(rawText) {
  const message = rawText.trim();
  if (!message || isSending) return;

  clearTalkingTimer();

  isSending = true;
  chatSendBtn.disabled = true;
  chatInput.value = "";

  appendChatMessage("user", message);
  chatHistory.push({ role: "user", text: message });

  chatTyping.hidden = false;
  chatMessages.scrollTop = chatMessages.scrollHeight;
  setTalking(true);

  try {
    const reply = await askAssistant(message, chatHistory);
    chatTyping.hidden = true;
    appendChatMessage("assistant", reply);
    chatHistory.push({ role: "assistant", text: reply });
    pulseRobotTalking(2200);
  } catch {
    chatTyping.hidden = true;
    appendChatMessage(
      "assistant",
      "দুঃখিত, এই মুহূর্তে উত্তর দিতে পারছি না। একটু পরে আবার চেষ্টা করো!"
    );
    setTalking(false);
  } finally {
    isSending = false;
    chatSendBtn.disabled = false;
  }
}

function handleChatSubmit(event) {
  event.preventDefault();
  submitChatMessage(chatInput.value);
}

function setupVoiceInput() {
  if (!isSpeechRecognitionSupported()) {
    chatMicBtn.hidden = true;
    return;
  }

  speechRecognizer = createSpeechRecognizer({
    onListeningChange: (listening) => {
      chatMicBtn.classList.toggle("is-listening", listening);
      chatMicBtn.setAttribute(
        "aria-label",
        listening ? "Stop voice input" : "Start voice input"
      );
    },
    onResult: (transcript) => {
      chatInput.value = transcript;
      submitChatMessage(transcript);
    },
  });

  chatMicBtn.addEventListener("click", () => {
    clearTalkingTimer();
    setTalking(false);
    speechRecognizer?.start(voiceLang);
  });
}

async function startARExperience() {
  startButton.disabled = true;
  hideOverlay();
  hideStatus();

  chatPanel.hidden = false;
  setChatExpanded(false);
  if (chatMessages.children.length === 0) {
    appendChatMessage(
      "assistant",
      "হ্যালো! আমি জারিফের অ্যাসিস্ট্যান্ট। ওর সম্পর্কে যেকোনো কিছু জানতে জিজ্ঞেস করো!"
    );
  }

  try {
    const stream = await requestCameraStream();
    await attachCameraStream(stream);
  } catch (error) {
    showStatus(getFallbackMessage(error));
  }
}

function init() {
  const arScene = initARScene(arViewport);
  setupVoiceInput();

  startButton.addEventListener("click", startARExperience);
  langToggleBtn.addEventListener("click", toggleLanguage);
  chatToggleBtn.addEventListener("click", toggleChatPanel);
  chatHeader.addEventListener("click", () => {
    if (chatPanel.classList.contains("is-minimized")) {
      setChatExpanded(true);
    }
  });
  chatForm.addEventListener("submit", handleChatSubmit);

  window.addEventListener("pagehide", () => {
    speechRecognizer?.stop();
    stopActiveStream();
    arScene.dispose();
  });
}

export { setTalking };

init();
