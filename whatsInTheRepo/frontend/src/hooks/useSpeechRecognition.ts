import { useEffect, useRef, useState } from "react";

interface SpeechResult {
  readonly length: number;
  readonly [index: number]: { transcript: string };
}

interface SpeechResultEvent {
  readonly results: {
    readonly length: number;
    readonly [index: number]: SpeechResult;
  };
}

interface SpeechErrorEvent {
  readonly error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionConstructor {
  new(): SpeechRecognitionInstance;
}

function getRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  const speechWindow = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };

  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
}

function speechErrorMessage(error: string): string | null {
  switch (error) {
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access was denied. Allow it in your browser settings and try again.";
    case "audio-capture":
      return "No microphone was found. Connect a microphone and try again.";
    case "no-speech":
      return "No speech was detected. Try again when you’re ready.";
    case "network":
      return "Voice input couldn’t connect. Check your connection and try again.";
    case "language-not-supported":
      return "Voice input isn’t available in your browser’s language.";
    default:
      return "Voice input stopped unexpectedly. Please try again.";
  }
}

export function useSpeechRecognition(onTranscript: (text: string) => void) {
  const recognition = useRef<SpeechRecognitionInstance | null>(null);
  const transcriptCallback = useRef(onTranscript);
  const stopping = useRef(false);

  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    transcriptCallback.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => () => {
    const current = recognition.current;

    recognition.current = null;
    current?.abort();
  }, []);

  function start() {
    const Recognition = getRecognitionConstructor();

    setError(null);
    if (!Recognition) {
      setError("Voice input isn’t supported in this browser. Try Chrome or Edge, or type your question.");

      return;
    }

    if (recognition.current) {
      if (!stopping.current) {
        return;
      }

      recognition.current.abort();
      recognition.current = null;
    }

    let instance: SpeechRecognitionInstance;

    try {
      instance = new Recognition();
    } catch {
      setError("Voice input couldn’t start. Please try again.");

      return;
    }

    recognition.current = instance;
    stopping.current = false;
    instance.continuous = true;
    instance.interimResults = true;
    instance.lang = navigator.language;
    instance.onstart = () => {
      if (recognition.current === instance) {
        setIsListening(true);
      }
    };
    instance.onend = () => {
      if (recognition.current === instance) {
        recognition.current = null;
        stopping.current = false;
        setIsListening(false);
      }
    };
    instance.onresult = (event) => {
      if (recognition.current !== instance) {
        return;
      }

      const transcript = Array.from({ length: event.results.length }, (_, index) => (
        event.results[index][0]?.transcript.trim() ?? ""
      )).filter(Boolean).join(" ");

      if (transcript) {
        transcriptCallback.current(transcript);
      }
    };
    instance.onerror = (event) => {
      if (recognition.current !== instance) {
        return;
      }

      recognition.current = null;
      stopping.current = false;
      setIsListening(false);
      setError(speechErrorMessage(event.error));
    };

    try {
      instance.start();
      setIsListening(true);
    } catch {
      recognition.current = null;
      setIsListening(false);
      setError("Voice input couldn’t start. Please try again.");
    }
  }

  function stop() {
    stopping.current = true;
    recognition.current?.stop();
    setIsListening(false);
  }

  function cancel() {
    const current = recognition.current;

    recognition.current = null;
    stopping.current = false;
    current?.abort();
    setIsListening(false);
  }

  return { isListening, error, start, stop, cancel };
}
