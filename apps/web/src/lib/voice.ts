/**
 * Browser Web Speech API helpers for Voice Ordering (Speech-In & Speech-Out).
 * Zero external dependencies or API keys required.
 */

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function createSpeechRecognition(lang: "en-IN" | "hi-IN"): SpeechRecognitionInstanceLike | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    return null;
  }
  const rec = new Ctor();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;
  return rec;
}

export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^[-*•]\s+/gm, "")
    .replace(/₹\s?(\d+)/g, "$1 rupees")
    .replace(/\s+/g, " ")
    .trim();
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) {
    return;
  }
  window.speechSynthesis.cancel();
}

export function speakText(
  rawText: string,
  lang: "en-IN" | "hi-IN",
  onEnd?: () => void
): boolean {
  if (!isSpeechSynthesisSupported()) {
    return false;
  }
  const clean = stripMarkdownForSpeech(rawText);
  if (!clean) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = lang;
  utterance.rate = 1.02;
  if (onEnd) {
    utterance.onend = onEnd;
    utterance.onerror = onEnd;
  }
  window.speechSynthesis.speak(utterance);
  return true;
}

const COMMON_HINDI_WORDS: Record<string, string> = {
  "भैया": "bhaiya",
  "भइया": "bhaiya",
  "आप": "aap",
  "यह": "yeh",
  "ये": "ye",
  "वह": "woh",
  "वो": "wo",
  "ऑर्डर": "order",
  "आर्डर": "order",
  "कर": "kar",
  "करो": "karo",
  "करलो": "karlo",
  "लीजिए": "lijiye",
  "कार्ट": "cart",
  "में": "mein",
  "मे": "me",
  "से": "se",
  "के": "ke",
  "की": "ki",
  "का": "ka",
  "को": "ko",
  "है": "hai",
  "हैं": "hain",
  "हूँ": "hoon",
  "नहीं": "nahi",
  "नहि": "nahi",
  "और": "aur",
  "एक": "ek",
  "दो": "do",
  "तीन": "teen",
  "चार": "char",
  "पांच": "paanch",
  "पाँच": "paanch",
  "ऐड": "add",
  "जोड़ो": "jodo",
  "डालो": "daalo",
  "दिखाओ": "dikhao",
  "बताओ": "batao",
  "चाहिए": "chahiye",
  "मुझे": "mujhe",
  "मेरा": "mera",
  "मेरी": "meri",
  "मेरे": "mere",
  "कुछ": "kuch",
  "अच्छा": "accha",
  "तीखा": "teekha",
  "कम": "kam",
  "ज्यादा": "zyada",
  "ज़्यादा": "zyada",
  "बिना": "bina",
  "पनीर": "paneer",
  "बिरयानी": "biryani",
  "चिकन": "chicken",
  "वेज": "veg",
  "जैन": "jain",
  "दाल": "dal",
  "रोटी": "roti",
  "नान": "naan",
  "राइस": "rice",
  "चावल": "chawal",
  "डोसा": "dosa",
  "इडली": "idli",
  "थाली": "thali",
  "खाना": "khana",
  "डिनर": "dinner",
  "लंच": "lunch",
  "ब्रेकफास्ट": "breakfast",
  "मेनू": "menu",
  "रेस्टोरेंट": "restaurant",
  "रुपये": "rupees",
  "रुपए": "rupees",
  "अंडर": "under",
  "प्लीज": "please",
  "प्लीज़": "please",
  "अभी": "abhi",
  "फिर": "phir"
};

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n",
  च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m",
  य: "y", र: "r", ल: "l", व: "v", श: "sh",
  ष: "sh", स: "s", ह: "h", ळ: "l",
  क़: "q", ख़: "kh", ग़: "gh", ज़: "z", ड़: "d", ढ़: "dh", फ़: "f"
};

const DEVANAGARI_VOWELS: Record<string, string> = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo",
  ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o", अॅ: "a"
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  "ा": "a", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
  "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
  "ॉ": "o", "ॅ": "a"
};

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0", "१": "1", "२": "2", "३": "3", "४": "4",
  "५": "5", "६": "6", "७": "7", "८": "8", "९": "9"
};

export function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/**
 * Converts Devanagari Hindi speech transcripts into readable Romanized Hinglish.
 * Uses a common ordering dictionary plus phonetic character mapping.
 */
export function transliterateDevanagariToHinglish(input: string): string {
  if (!containsDevanagari(input)) {
    return input;
  }

  return input
    .split(/(\s+)/)
    .map((token) => {
      if (!token || /^\s+$/.test(token)) {
        return token;
      }
      const stripped = token.replace(/[.,!?।]+$/g, "");
      const punct = token.slice(stripped.length).replace(/।/g, ".");
      if (COMMON_HINDI_WORDS[stripped]) {
        return COMMON_HINDI_WORDS[stripped] + punct;
      }

      let out = "";
      for (let i = 0; i < stripped.length; i += 1) {
        const ch = stripped[i]!;
        const next = stripped[i + 1];
        if (DEVANAGARI_DIGITS[ch]) {
          out += DEVANAGARI_DIGITS[ch];
        } else if (DEVANAGARI_VOWELS[ch]) {
          out += DEVANAGARI_VOWELS[ch];
        } else if (DEVANAGARI_CONSONANTS[ch]) {
          out += DEVANAGARI_CONSONANTS[ch];
          if (next === "्") {
            // Halant suppresses inherent vowel
            i += 1;
          } else if (next && DEVANAGARI_MATRAS[next]) {
            out += DEVANAGARI_MATRAS[next];
            i += 1;
          } else if (next && next !== "ं" && next !== "ँ" && i < stripped.length - 1) {
            out += "a";
          }
        } else if (ch === "ं" || ch === "ँ") {
          out += "n";
        } else if (ch === "ः") {
          out += "h";
        } else if (ch === "़") {
          // Nukta handled in combined lookup where possible
        } else if (ch === "।") {
          out += ".";
        } else {
          out += ch;
        }
      }
      return out + punct;
    })
    .join("");
}
