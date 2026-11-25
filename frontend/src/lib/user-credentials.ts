/**
 * Helpers for storing user-provided Gemini API key and YouTube cookies in localStorage.
 *
 * Stored only on the user's device and sent to the backend when processing their tasks.
 */

const GEMINI_API_KEY_STORAGE = "supoclip:gemini-api-key";
const YOUTUBE_COOKIES_STORAGE = "supoclip:youtube-cookies";

export interface UserCredentials {
  geminiApiKey: string | null;
  youtubeCookies: string | null;
}

function safeGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(key);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
}

function safeSet(key: string, val: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!val || val.trim().length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, val.trim());
    }
  } catch {
    // localStorage unavailable or full
  }
}

export function getStoredGeminiApiKey(): string | null {
  return safeGet(GEMINI_API_KEY_STORAGE);
}

export function setStoredGeminiApiKey(key: string | null): void {
  safeSet(GEMINI_API_KEY_STORAGE, key);
}

export function getStoredYoutubeCookies(): string | null {
  return safeGet(YOUTUBE_COOKIES_STORAGE);
}

export function setStoredYoutubeCookies(cookies: string | null): void {
  safeSet(YOUTUBE_COOKIES_STORAGE, cookies);
}

export function getStoredUserCredentials(): UserCredentials {
  return {
    geminiApiKey: getStoredGeminiApiKey(),
    youtubeCookies: getStoredYoutubeCookies(),
  };
}

export function clearStoredCredentials(): void {
  safeSet(GEMINI_API_KEY_STORAGE, null);
  safeSet(YOUTUBE_COOKIES_STORAGE, null);
}
