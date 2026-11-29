'use client';

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import toast from '../../../utils/toast';
import {
  parseVietnameseFoodTokens,
  sanitizeSpeechTranscript,
} from '../../../utils/smartFoodParser';
import { compressDataUrlImage } from '../../../utils/imageCompression';

export type SmartFoodTab = 'voice' | 'text' | 'camera';

export interface UseSmartFoodInputParams {
  initialTab?: SmartFoodTab;
  onAnalyze: (rawText: string) => void;
  onAnalyzeImage?: (base64Image: string) => void;
}

type SpeechRecognitionInstance = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

interface SpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}

const SILENCE_TIMEOUT_MS = 2500;
export const EXAMPLE_FOOD_SAMPLE = 'Cơm trắng 180 gram, Ức gà sống 180 gram';

function extractSpeechTranscript(
  results: SpeechRecognitionEvent['results'],
): string {
  let finalTranscript = '';
  let interimTranscript = '';

  for (let i = 0; i < results.length; ++i) {
    const item = results[i];
    if (!item || !item[0]) continue;
    const piece = (item[0].transcript || '').trim();
    if (!piece) continue;

    if (item.isFinal) {
      const pieceLower = piece.toLowerCase();
      const finalLower = finalTranscript.toLowerCase();

      // Deduplicate tokens from speech engine
      if (finalLower === pieceLower || finalLower.endsWith(pieceLower)) {
        continue;
      }

      // Replace if speech service re-emits cumulative transcript
      if (finalLower && pieceLower.startsWith(finalLower)) {
        finalTranscript = piece;
      } else {
        finalTranscript += (finalTranscript ? ' ' : '') + piece;
      }
    } else {
      interimTranscript = piece;
    }
  }

  let rawText = '';
  if (finalTranscript && interimTranscript) {
    if (interimTranscript.toLowerCase().startsWith(finalTranscript.toLowerCase())) {
      rawText = interimTranscript;
    } else {
      rawText = `${finalTranscript} ${interimTranscript}`;
    }
  } else {
    rawText = finalTranscript || interimTranscript;
  }

  return sanitizeSpeechTranscript(rawText);
}

/**
 * Manages SmartFoodInputView state, Web Speech API recognition,
 * microphone permission prompts, text submission, and camera/gallery image compression.
 */
export function useSmartFoodInput({
  initialTab = 'voice',
  onAnalyze,
  onAnalyzeImage,
}: UseSmartFoodInputParams) {
  const [activeTab, setActiveTab] = useState<SmartFoodTab>(initialTab);
  const [textInput, setTextInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [speechTranscript, setSpeechTranscript] = useState('');
  const [micPermissionDenied, setMicPermissionDenied] = useState(false);
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);

  // Camera & Image state
  const [selectedImagePreview, setSelectedImagePreview] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const cameraCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const fileLibraryInputRef = useRef<HTMLInputElement | null>(null);

  const isListeningRef = useRef(false);
  const latestTranscriptRef = useRef('');
  const hasTriggeredAnalyzeRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Check microphone permission when Voice tab is active
  useEffect(() => {
    if (
      activeTab === 'voice' &&
      typeof navigator !== 'undefined' &&
      navigator.permissions?.query
    ) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((permissionStatus) => {
          if (permissionStatus.state === 'denied') {
            setMicPermissionDenied(true);
          } else if (permissionStatus.state === 'granted') {
            setMicPermissionDenied(false);
          }
          permissionStatus.onchange = () => {
            if (permissionStatus.state === 'granted') {
              setMicPermissionDenied(false);
            } else if (permissionStatus.state === 'denied') {
              setMicPermissionDenied(true);
            }
          };
        })
        .catch(() => {});
    }
  }, [activeTab]);

  const stopListening = useCallback(() => {
    isListeningRef.current = false;
    setIsListening(false);
    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        void 0;
      }
    }
  }, []);

  const triggerAnalyze = useCallback(
    (textToAnalyze: string) => {
      const q = sanitizeSpeechTranscript(textToAnalyze);
      if (!q || hasTriggeredAnalyzeRef.current) return;
      hasTriggeredAnalyzeRef.current = true;
      stopListening();
      onAnalyze(q);
    },
    [onAnalyze, stopListening],
  );

  const startListening = useCallback(() => {
    const SpeechRecognitionClass =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      toast.info(
        'Trình duyệt của bạn chưa hỗ trợ nhận diện giọng nói trực tiếp. Hãy sử dụng tab Nhập văn bản nhé!',
      );
      setActiveTab('text');
      return;
    }

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          void 0;
        }
      }

      hasTriggeredAnalyzeRef.current = false;
      latestTranscriptRef.current = '';

      const recognition = new SpeechRecognitionClass();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'vi-VN';

      recognition.onstart = () => {
        isListeningRef.current = true;
        setIsListening(true);
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        const fullText = extractSpeechTranscript(event.results);
        if (!fullText) return;

        setSpeechTranscript(fullText);
        latestTranscriptRef.current = fullText;

        if (silenceTimeoutRef.current) {
          clearTimeout(silenceTimeoutRef.current);
        }
        silenceTimeoutRef.current = setTimeout(() => {
          if (
            latestTranscriptRef.current.trim() &&
            !hasTriggeredAnalyzeRef.current
          ) {
            triggerAnalyze(latestTranscriptRef.current);
          }
        }, SILENCE_TIMEOUT_MS);
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error !== 'aborted' && event.error !== 'no-speech') {
          console.warn('Speech recognition error:', event.error);
        }
        if (
          event.error === 'not-allowed' ||
          event.error === 'service-not-allowed'
        ) {
          setMicPermissionDenied(true);
          toast.error(
            'Vui lòng cấp quyền truy cập Microphone cho trình duyệt để nói món ăn.',
          );
          isListeningRef.current = false;
          setIsListening(false);
        }
      };

      recognition.onend = () => {
        isListeningRef.current = false;
        setIsListening(false);
        if (silenceTimeoutRef.current) {
          clearTimeout(silenceTimeoutRef.current);
          silenceTimeoutRef.current = null;
        }

        const text = latestTranscriptRef.current.trim();
        if (text && !hasTriggeredAnalyzeRef.current) {
          setTimeout(() => {
            if (!hasTriggeredAnalyzeRef.current) {
              triggerAnalyze(text);
            }
          }, 350);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (error) {
      console.error('Failed to start speech recognition:', error);
      isListeningRef.current = false;
      setIsListening(false);
    }
  }, [triggerAnalyze]);

  // Clean up when switching away from voice tab or unmounting
  useEffect(() => {
    if (activeTab !== 'voice') {
      stopListening();
    }
  }, [activeTab, stopListening]);

  useEffect(() => {
    return () => {
      stopListening();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          void 0;
        }
      }
    };
  }, [stopListening]);

  const requestMicPermission = useCallback(async () => {
    setIsRequestingPermission(true);
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices?.getUserMedia
      ) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        stream.getTracks().forEach((track) => track.stop());
        setMicPermissionDenied(false);
        toast.success('Đã cấp quyền Microphone thành công! Bắt đầu nói...');
        startListening();
      } else {
        startListening();
      }
    } catch (err: unknown) {
      console.warn('Microphone permission request rejected:', err);
      setMicPermissionDenied(true);
      toast.error(
        'Quyền truy cập Microphone bị từ chối. Vui lòng bật quyền trong cài đặt trình duyệt.',
      );
    } finally {
      setIsRequestingPermission(false);
    }
  }, [startListening]);

  const handleMicToggle = useCallback(async () => {
    if (isListeningRef.current || isListening) {
      const text = latestTranscriptRef.current.trim() || speechTranscript.trim();
      stopListening();
      if (text && !hasTriggeredAnalyzeRef.current) {
        triggerAnalyze(text);
      }
    } else {
      hasTriggeredAnalyzeRef.current = false;
      latestTranscriptRef.current = '';
      setSpeechTranscript('');
      await requestMicPermission();
    }
  }, [
    isListening,
    speechTranscript,
    stopListening,
    triggerAnalyze,
    requestMicPermission,
  ]);

  const handleAnalyzeText = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (!textInput.trim()) {
        toast.error('Vui lòng nhập tên món ăn và trọng lượng');
        return;
      }
      onAnalyze(textInput.trim());
    },
    [textInput, onAnalyze],
  );

  const handleImageFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      if (!file.type.startsWith('image/')) {
        toast.error('Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP).');
        return;
      }

      try {
        setIsCompressing(true);
        const compressedData = await compressDataUrlImage(file, {
          maxDimension: 1024,
          quality: 0.82,
          readErrorMessage: 'Không thể tải tệp hình ảnh.',
          loadErrorMessage: 'Không thể đọc hình ảnh.',
        });
        setSelectedImagePreview(compressedData);
        e.target.value = '';
        if (onAnalyzeImage) {
          onAnalyzeImage(compressedData);
        }
      } catch (err: unknown) {
        console.error('Image compression failed:', err);
        toast.error('Không thể xử lý hình ảnh. Vui lòng thử lại!');
      } finally {
        setIsCompressing(false);
      }
    },
    [onAnalyzeImage],
  );

  const selectTab = useCallback(
    (tab: SmartFoodTab) => {
      setActiveTab(tab);
      if (tab !== 'voice') {
        stopListening();
      }
    },
    [stopListening],
  );

  const handleAnalyzeVoiceSample = useCallback(() => {
    const sample = speechTranscript || EXAMPLE_FOOD_SAMPLE;
    setSpeechTranscript(sample);
    triggerAnalyze(sample);
  }, [speechTranscript, triggerAnalyze]);

  const handleSwitchToTextFromMicDenied = useCallback(() => {
    setMicPermissionDenied(false);
    setActiveTab('text');
  }, []);

  const handleOpenCameraCapture = useCallback(() => {
    cameraCaptureInputRef.current?.click();
  }, []);

  const handleOpenFileLibrary = useCallback(() => {
    fileLibraryInputRef.current?.click();
  }, []);

  const handleReanalyzeSelectedImage = useCallback(() => {
    if (selectedImagePreview) {
      onAnalyzeImage?.(selectedImagePreview);
    }
  }, [selectedImagePreview, onAnalyzeImage]);

  const recognizedTokens = parseVietnameseFoodTokens(
    activeTab === 'voice' ? speechTranscript : textInput,
  );

  return {
    activeTab,
    selectTab,
    textInput,
    setTextInput,
    isListening,
    speechTranscript,
    micPermissionDenied,
    isRequestingPermission,
    selectedImagePreview,
    isCompressing,
    cameraCaptureInputRef,
    fileLibraryInputRef,
    recognizedTokens,
    requestMicPermission,
    handleMicToggle,
    handleAnalyzeText,
    handleImageFileChange,
    handleAnalyzeVoiceSample,
    handleSwitchToTextFromMicDenied,
    handleOpenCameraCapture,
    handleOpenFileLibrary,
    handleReanalyzeSelectedImage,
  };
}
