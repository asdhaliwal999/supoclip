import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  getStoredYoutubeCookies,
  setStoredYoutubeCookies,
  getStoredUserCredentials,
  clearStoredCredentials,
} from "./user-credentials";

describe("user-credentials", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
  });

  it("stores and retrieves gemini api key", () => {
    expect(getStoredGeminiApiKey()).toBeNull();
    setStoredGeminiApiKey("AIzaSyTestKey123");
    expect(getStoredGeminiApiKey()).toBe("AIzaSyTestKey123");
    setStoredGeminiApiKey("");
    expect(getStoredGeminiApiKey()).toBeNull();
  });

  it("stores and retrieves youtube cookies", () => {
    expect(getStoredYoutubeCookies()).toBeNull();
    const cookieData = "# Netscape HTTP Cookie File\n.youtube.com TRUE / FALSE 1234567890 SID test";
    setStoredYoutubeCookies(cookieData);
    expect(getStoredYoutubeCookies()).toBe(cookieData);
    setStoredYoutubeCookies(null);
    expect(getStoredYoutubeCookies()).toBeNull();
  });

  it("clears credentials and returns aggregated object", () => {
    setStoredGeminiApiKey("gemini-123");
    setStoredYoutubeCookies("cookie-data");
    expect(getStoredUserCredentials()).toEqual({
      geminiApiKey: "gemini-123",
      youtubeCookies: "cookie-data",
    });
    clearStoredCredentials();
    expect(getStoredUserCredentials()).toEqual({
      geminiApiKey: null,
      youtubeCookies: null,
    });
  });
});
