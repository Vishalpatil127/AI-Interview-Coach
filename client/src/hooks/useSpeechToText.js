import { useCallback, useEffect, useRef, useState } from 'react';

function getSpeechRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export default function useSpeechToText({ lang = 'en-US' } = {}) {
  const SpeechRecognition = getSpeechRecognition();
  const hasSupport = !!SpeechRecognition;

  const recognitionRef = useRef(null);
  const shouldListenRef = useRef(false);
  const restartTimerRef = useRef(null);
  const [isListening, setIsListening] = useState(false);
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speechError, setSpeechError] = useState('');

  const resetTranscript = useCallback(() => {
    setFinalTranscript('');
    setInterimTranscript('');
    setSpeechError('');
  }, []);

  const handleResult = useCallback((event) => {
    let interim = '';
    let final = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const text = result[0]?.transcript || '';
      if (result.isFinal) final += (final ? ' ' : '') + text.trim();
      else interim += (interim ? ' ' : '') + text.trim();
    }

    if (final) {
      setFinalTranscript((prev) => (prev ? prev + ' ' + final : final));
    }
    setInterimTranscript(interim);
  }, []);

  const handleEnd = useCallback((instance) => {
    if (!shouldListenRef.current || recognitionRef.current !== instance) {
      setIsListening(false);
      return;
    }

    restartTimerRef.current = setTimeout(() => {
      if (!shouldListenRef.current || recognitionRef.current !== instance) return;
      try {
        instance.start();
      } catch {
        shouldListenRef.current = false;
        recognitionRef.current = null;
        setIsListening(false);
        setSpeechError('Speech recognition stopped unexpectedly. Please restart the microphone or type your answer.');
      }
    }, 250);
  }, []);

  const handleError = useCallback((event) => {
    const err = event?.error || event;
    const messages = {
      'not-allowed': 'Microphone access was denied. Allow microphone access in your browser settings or type your answer.',
      'service-not-allowed': 'Speech recognition is blocked by this browser. Type your answer instead.',
      'audio-capture': 'No microphone was found. Connect a microphone or type your answer.',
      'no-speech': 'No speech was detected. Try again or type your answer.',
      network: 'Speech recognition is unavailable due to a network issue. Type your answer instead.',
    };
    const errorCode = typeof err === 'string' ? err : err?.error;
    setSpeechError(messages[errorCode] || err?.message || 'Speech recognition failed. Type your answer instead.');
    shouldListenRef.current = false;
    setIsListening(false);
  }, []);

  const stopListening = useCallback(() => {
    shouldListenRef.current = false;
    clearTimeout(restartTimerRef.current);
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onend = null;
        rec.onerror = null;
        rec.stop();
      } catch {}
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(async () => {
    if (!SpeechRecognition) return;

    stopListening();
    setSpeechError('');

    const instance = new SpeechRecognition();
    instance.lang = lang;
    instance.interimResults = true;
    instance.continuous = true;
    instance.maxAlternatives = 1;
    instance.onresult = handleResult;
    instance.onend = () => handleEnd(instance);
    instance.onerror = handleError;

    recognitionRef.current = instance;

    try {
      if (navigator.permissions && navigator.permissions.query) {
        try {
          const p = await navigator.permissions.query({ name: 'microphone' });
          if (p?.state === 'denied') {
            setSpeechError('Microphone access denied. Please allow microphone permissions and try again.');
            recognitionRef.current = null;
            return;
          }
        } catch {}
      }

      if (recognitionRef.current !== instance) return;
      shouldListenRef.current = true;
      instance.start();
      setIsListening(true);
    } catch (err) {
      shouldListenRef.current = false;
      recognitionRef.current = null;
      setIsListening(false);
      setSpeechError(err?.message || 'Could not start speech recognition. Check microphone permissions or type your answer.');
    }
  }, [SpeechRecognition, handleResult, handleEnd, handleError, lang, stopListening]);

  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      clearTimeout(restartTimerRef.current);
      const rec = recognitionRef.current;
      if (rec) {
        try {
          rec.onresult = null;
          rec.onend = null;
          rec.onerror = null;
          rec.stop();
        } catch {}
      }
    };
  }, []);

  const transcript = [finalTranscript, interimTranscript].filter(Boolean).join(interimTranscript ? ' ' : '');

  return {
    isListening,
    transcript,
    startListening,
    stopListening,
    resetTranscript,
    hasSupport,
    speechError,
  };
}
