/** Browser speech recognition helpers. Audio is handled by the browser; nothing is stored. */

export type SpeechResultAlternative = { transcript: string };
export type SpeechResult = {
  isFinal: boolean;
  [index: number]: SpeechResultAlternative;
};
export type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<SpeechResult>;
};
export type SpeechErrorEvent = { error: string };
export type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

/** Chrome exposes the prefixed constructor on Android; Safari may expose neither. */
export function speechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as SpeechWindow;
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

/** Append a final transcript without losing the officer's typed text or adding double spaces. */
export function appendSpeechText(previous: string, spoken: string): string {
  const clean = spoken.replace(/\s+/g, ' ').trim();
  const base = previous.replace(/\s+$/, '');
  if (!clean) return base;
  if (!base) return clean;
  return `${base} ${clean}`;
}

/** Bangla copy for the browser's speech error codes. */
export function speechErrorMessage(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'মাইকের অনুমতি দেওয়া হয়নি। ব্রাউজারের সেটিংসে মাইকের অনুমতি দিন।';
    case 'no-speech':
      return 'কিছু শোনা যায়নি। আবার মাইক চালু করে বলুন।';
    case 'audio-capture':
      return 'মাইক পাওয়া যাচ্ছে না। ফোনের মাইক ঠিক আছে কি না দেখুন।';
    case 'network':
      return 'ব্রাউজারের বাক্য-লেখা সার্ভারে পৌঁছাচ্ছে না। ইন্টারনেট দেখুন, বা নোট টাইপ করুন।';
    case 'aborted':
      return '';
    default:
      return 'মাইক দিয়ে লেখা যায়নি। নোট টাইপ করে নিন।';
  }
}
