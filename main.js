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

const chatTriggerBtn = document.getElementById("chat-trigger-btn");
const chatPanel = document.getElementById("chat-panel");
const langToggleBtn = document.getElementById("lang-toggle-btn");
const chatCloseBtn = document.getElementById("chat-close-btn");
const chatMessages = document.getElementById("chat-messages");
const chatTyping = document.getElementById("chat-typing");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatMicBtn = document.getElementById("chat-mic-btn");
const chatSendBtn = document.getElementById("chat-send-btn");

const EXACT_FRONT_CONSTRAINTS = {
  video: { facingMode: { exact: "user" } },
  audio: false,
};

const IDEAL_FRONT_CONSTRAINTS = {
  video: { facingMode: "user" },
  audio: false,
};

let activeStream = null;
let hasStartedAR = false;
let isSending = false;
let voiceLang = "en-US";
let talkingTimeoutId = null;
let speechRecognizer = null;
const MAX_SESSION_MESSAGES = 20;
const chatHistory = [];

function pushToSessionMemory(role, text) {
  chatHistory.push({ role, text });
  if (chatHistory.length > MAX_SESSION_MESSAGES) {
    chatHistory.splice(0, chatHistory.length - MAX_SESSION_MESSAGES);
  }
}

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

function stopStream(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function stopActiveStream() {
  stopStream(activeStream);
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

function isRearCameraTrack(track) {
  if (!track) return false;
  const facingMode = track.getSettings?.().facingMode;
  if (facingMode === "environment") return true;
  const label = track.label?.toLowerCase() || "";
  return /\b(back|rear|environment)\b/.test(label);
}

async function selectFrontCameraByDeviceId(currentStream) {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return currentStream;
  }

  const devices = await navigator.mediaDevices.enumerateDevices();
  const frontDevice = devices.find(
    (device) =>
      device.kind === "videoinput" && /(front|user)/i.test(device.label)
  );
  if (!frontDevice) {
    return currentStream;
  }

  const currentDeviceId = currentStream
    .getVideoTracks()[0]
    ?.getSettings?.().deviceId;
  if (currentDeviceId === frontDevice.deviceId) {
    return currentStream;
  }

  stopStream(currentStream);
  return navigator.mediaDevices.getUserMedia({
    video: { deviceId: { exact: frontDevice.deviceId } },
    audio: false,
  });
}

async function requestCameraStream() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("MediaDevicesUnavailable");
  }

  stopActiveStream();

  try {
    return await navigator.mediaDevices.getUserMedia(EXACT_FRONT_CONSTRAINTS);
  } catch (error) {
    if (error?.name !== "OverconstrainedError") {
      throw error;
    }

    const fallbackStream = await navigator.mediaDevices.getUserMedia(
      IDEAL_FRONT_CONSTRAINTS
    );
    const activeTrack = fallbackStream.getVideoTracks()[0];
    if (isRearCameraTrack(activeTrack)) {
      return selectFrontCameraByDeviceId(fallbackStream);
    }
    return fallbackStream;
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

function toggleLanguage() {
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

function openChat() {
  if (!hasStartedAR || !chatPanel.hidden) return;
  chatTriggerBtn.hidden = true;
  chatPanel.hidden = false;
  setGalleryVisible(false);

  if (chatMessages.children.length === 0) {
    appendChatMessage(
      "assistant",
      "আরে হ্যালো! জারিফকে নিয়ে যা জানতে চাও জিজ্ঞেস করো!"
    );
  }
}

function closeChat() {
  chatPanel.hidden = true;
  chatTriggerBtn.hidden = false;
  setGalleryVisible(true);
}

async function submitChatMessage(rawText) {
  const message = rawText.trim();
  if (!message || isSending) return;

  clearTalkingTimer();

  isSending = true;
  chatSendBtn.disabled = true;
  chatInput.value = "";

  appendChatMessage("user", message);
  pushToSessionMemory("user", message);

  chatTyping.hidden = false;
  chatMessages.scrollTop = chatMessages.scrollHeight;
  setTalking(true);

  try {
    const reply = await askAssistant(message, chatHistory);
    chatTyping.hidden = true;
    appendChatMessage("assistant", reply);
    pushToSessionMemory("assistant", reply);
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
  hasStartedAR = true;
  hideOverlay();
  hideStatus();

  chatTriggerBtn.hidden = false;
  setGalleryVisible(true);

  try {
    const stream = await requestCameraStream();
    await attachCameraStream(stream);
  } catch (error) {
    showStatus(getFallbackMessage(error));
  }
}

function init() {
  const arScene = initARScene(arViewport, {
    onAvatarTap: openChat,
  });
  setupVoiceInput();

  startButton.addEventListener("click", startARExperience);
  chatTriggerBtn.addEventListener("click", openChat);
  chatCloseBtn.addEventListener("click", closeChat);
  langToggleBtn.addEventListener("click", toggleLanguage);
  chatForm.addEventListener("submit", handleChatSubmit);

  window.addEventListener("pagehide", () => {
    speechRecognizer?.stop();
    stopActiveStream();
    arScene.dispose();
  });
}

export { setTalking };

init();
