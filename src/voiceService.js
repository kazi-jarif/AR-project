const SpeechRecognitionCtor =
  typeof window !== "undefined"
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

export function isSpeechRecognitionSupported() {
  return Boolean(SpeechRecognitionCtor);
}

export function createSpeechRecognizer({
  onResult,
  onListeningChange,
  onError,
} = {}) {
  if (!SpeechRecognitionCtor) {
    return null;
  }

  let recognition = null;
  let listening = false;
  let currentLang = "en-US";

  function setListening(next) {
    if (listening === next) return;
    listening = next;
    onListeningChange?.(listening);
  }

  function start(lang = currentLang) {
    currentLang = lang;
    if (listening) {
      stop();
      return;
    }

    recognition = new SpeechRecognitionCtor();
    recognition.lang = currentLang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    recognition.onstart = () => {
      setListening(true);
    };

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        onResult?.(transcript);
      }
    };

    recognition.onerror = (event) => {
      setListening(false);
      onError?.(event.error);
    };

    recognition.onend = () => {
      setListening(false);
    };

    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  }

  function stop() {
    if (!recognition) return;
    try {
      recognition.stop();
    } catch {
      setListening(false);
    }
  }

  return {
    start,
    stop,
    isListening: () => listening,
  };
}
