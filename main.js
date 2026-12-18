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
const statusMessage = document.getElementById("status-message");

const quickChatWidget = document.getElementById("quick-chat-widget");
const quickChatHeader = document.getElementById("quick-chat-header");
const quickChatForm = document.getElementById("quick-chat-form");
const quickChatInput = document.getElementById("quick-chat-input");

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

const MAX_SESSION_MESSAGES = 20;
const chatHistory = [];

let activeStream = null;
let isSending = false;
let voiceLang = "en-US";
let talkingTimeoutId = null;
let speechRecognizer = null;

function pushToSessionMemory(role, text) {
  chatHistory.push({ role, text });
  if (chatHistory.length > MAX_SESSION_MESSAGES) {
    chatHistory.splice(0, chatHistory.length - MAX_SESSION_MESSAGES);
  }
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

function retryVideoPlayOnFirstGesture() {
  const resume = async () => {
    document.removeEventListener("pointerdown", resume);
    document.removeEventListener("touchstart", resume);
    try {
      await cameraFeed.play();
      cameraFeed.classList.add("is-active");
    } catch {
      // Ignore if still blocked
    }
  };

  document.addEventListener("pointerdown", resume, { once: true });
  document.addEventListener("touchstart", resume, { once: true });
}

async function attachCameraStream(stream) {
  stopActiveStream();
  activeStream = stream;
  cameraFeed.srcObject = stream;

  try {
    await cameraFeed.play();
    cameraFeed.classList.add("is-active");
  } catch {
    retryVideoPlayOnFirstGesture();
  }
}

async function startFrontCamera() {
  hideStatus();
  try {
    const stream = await requestCameraStream();
    await attachCameraStream(stream);
  } catch (error) {
    showStatus(getFallbackMessage(error));
  }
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

function openChat({ focusInput = true } = {}) {
  if (!chatPanel.hidden) return;

  const draft = quickChatInput.value;
  if (draft && !chatInput.value) {
    chatInput.value = draft;
    quickChatInput.value = "";
  }

  quickChatWidget.hidden = true;
  chatPanel.hidden = false;
  setGalleryVisible(false);

  if (chatMessages.children.length === 0) {
    appendChatMessage(
      "assistant",
      "আরে হ্যালো! জারিফকে নিয়ে যা জানতে চাও জিজ্ঞেস করো!"
    );
  }

  if (focusInput) {
    chatInput.focus();
  }
}

function closeChat() {
  chatPanel.hidden = true;
  quickChatWidget.hidden = false;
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
      "নেটওয়ার্কে একটু সমস্যা হচ্ছে, একটু পর আবার মেসেজ দাও!"
    );
    setTalking(false);
  } finally {
    isSending = false;
    chatSendBtn.disabled = false;
  }
}

function handleQuickChatSubmit(event) {
  event.preventDefault();
  const message = quickChatInput.value.trim();
  quickChatInput.value = "";
  openChat({ focusInput: !message });
  if (message) {
    submitChatMessage(message);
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

function setupKeyboardViewportOffset() {
  if (!window.visualViewport) return;

  const updateOffset = () => {
    const offset = Math.max(
      0,
      window.innerHeight -
        window.visualViewport.height -
        window.visualViewport.offsetTop
    );
    document.documentElement.style.setProperty(
      "--keyboard-offset",
      `${offset}px`
    );
  };

  window.visualViewport.addEventListener("resize", updateOffset);
  window.visualViewport.addEventListener("scroll", updateOffset);
}

function init() {
  const arScene = initARScene(arViewport, {
    onAvatarTap: () => openChat({ focusInput: true }),
  });
  setGalleryVisible(true);
  setupVoiceInput();
  setupKeyboardViewportOffset();
  startFrontCamera();

  quickChatHeader.addEventListener("click", () =>
    openChat({ focusInput: true })
  );
  quickChatForm.addEventListener("submit", handleQuickChatSubmit);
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
