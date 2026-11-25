"use client";

import { useEffect, useState, useId } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, Key, Cookie, Upload, Trash2, Check, Sparkles, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  getStoredGeminiApiKey,
  getStoredYoutubeCookies,
  setStoredGeminiApiKey,
  setStoredYoutubeCookies,
  clearStoredCredentials,
} from "@/lib/user-credentials";

interface UserCredentialsCardProps {
  onSaved?: () => void;
  compact?: boolean;
}

export function UserCredentialsCard({ onSaved, compact = false }: UserCredentialsCardProps) {
  const [geminiKey, setGeminiKey] = useState("");
  const [cookiesText, setCookiesText] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const fileInputId = useId();

  useEffect(() => {
    setGeminiKey(getStoredGeminiApiKey() ?? "");
    setCookiesText(getStoredYoutubeCookies() ?? "");
  }, []);

  const handleSave = () => {
    setStoredGeminiApiKey(geminiKey.trim() || null);
    setStoredYoutubeCookies(cookiesText.trim() || null);
    setIsSaved(true);
    toast.success("Credentials saved to browser localStorage!");
    setTimeout(() => setIsSaved(false), 2500);
    onSaved?.();
  };

  const handleClear = () => {
    clearStoredCredentials();
    setGeminiKey("");
    setCookiesText("");
    toast.info("Cleared local credentials");
    onSaved?.();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      if (typeof content === "string") {
        setCookiesText(content);
        toast.success(`Loaded ${file.name}`);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const hasKey = Boolean(geminiKey.trim());
  const hasCookies = Boolean(cookiesText.trim());

  return (
    <div className="space-y-5 w-full min-w-0 max-w-full">
      <div className="rounded-xl border bg-muted/40 p-3.5 text-xs text-muted-foreground leading-relaxed break-words">
        <p className="flex items-center gap-1.5 font-medium text-foreground mb-1">
          <Sparkles className="size-3.5 text-brand shrink-0" />
          Stored strictly in your browser&apos;s localStorage
        </p>
        These credentials never leave your browser except directly attached to your own processing requests.
        Use your own Gemini API key for unlimited AI quota, and your YouTube cookies to bypass bot checks or age-restrictions.
      </div>

      {/* Gemini API Key */}
      <div className="space-y-2 w-full min-w-0">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="gemini-key" className="flex items-center gap-2 text-sm font-semibold">
            <Key className="size-4 text-brand shrink-0" />
            Gemini API Key
          </Label>
          {hasKey && (
            <Badge variant="secondary" className="text-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 shrink-0">
              <Check className="size-3 mr-1" /> Active
            </Badge>
          )}
        </div>
        <div className="relative w-full min-w-0">
          <Input
            id="gemini-key"
            type={showKey ? "text" : "password"}
            placeholder="AIzaSy..."
            value={geminiKey}
            onChange={(e) => setGeminiKey(e.target.value)}
            className="pr-10 font-mono text-xs w-full min-w-0"
          />
          <button
            type="button"
            onClick={() => setShowKey(!showKey)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            title={showKey ? "Hide key" : "Show key"}
          >
            {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
          <span>Used for transcript analysis and clipping models.</span>
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-brand hover:underline font-medium shrink-0"
          >
            Get free key from Google AI Studio <ExternalLink className="size-3" />
          </a>
        </div>
      </div>

      {/* YouTube Cookies */}
      <div className="space-y-2 w-full min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor="yt-cookies" className="flex items-center gap-2 text-sm font-semibold">
            <Cookie className="size-4 text-amber-500 shrink-0" />
            YouTube Cookies (<code className="text-[11px] font-mono">Netscape / JSON</code>)
          </Label>
          <div className="flex items-center gap-2 shrink-0">
            {hasCookies && (
              <Badge variant="secondary" className="text-xs bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20">
                <Check className="size-3 mr-1" /> Cookies loaded
              </Badge>
            )}
            <input
              id={fileInputId}
              type="file"
              accept=".txt,.json"
              className="hidden"
              onChange={handleFileUpload}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => document.getElementById(fileInputId)?.click()}
            >
              <Upload className="size-3 mr-1" /> Upload .txt / .json
            </Button>
          </div>
        </div>
        <Textarea
          id="yt-cookies"
          rows={compact ? 4 : 5}
          placeholder="# Netscape HTTP Cookie File or Cookie-Editor JSON export&#10;[{ &quot;domain&quot;: &quot;.youtube.com&quot;, &quot;name&quot;: &quot;__Secure-3PSID&quot;, ... }]&#10;or&#10;.youtube.com&#9;TRUE&#9;/&#9;TRUE&#9;1828011657&#9;..."
          value={cookiesText}
          onChange={(e) => setCookiesText(e.target.value)}
          style={{ fieldSizing: "fixed" }}
          className="font-mono text-xs leading-normal resize-y max-w-full w-full min-w-0 h-32 max-h-48 overflow-auto whitespace-pre break-all [field-sizing:fixed]"
          wrap="soft"
        />
        <p className="text-xs text-muted-foreground break-words">
          Paste either Netscape format (e.g. from <em>&quot;Get cookies.txt LOCALLY&quot;</em>) or raw JSON export directly from <em>Cookie-Editor</em>. SupoClip automatically detects and converts both formats. Enables processing member-only or age-restricted videos.
        </p>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleClear}
          disabled={!hasKey && !hasCookies}
          className="text-muted-foreground hover:text-destructive text-xs"
        >
          <Trash2 className="size-3.5 mr-1.5" /> Clear All
        </Button>
        <Button
          type="button"
          onClick={handleSave}
          size="sm"
          className="font-medium"
        >
          {isSaved ? (
            <>
              <Check className="size-4 mr-1.5 text-emerald-400" /> Saved
            </>
          ) : (
            "Save to Local Storage"
          )}
        </Button>
      </div>
    </div>
  );
}
