"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { UserCredentialsCard } from "./user-credentials-card";
import { getStoredGeminiApiKey, getStoredYoutubeCookies } from "@/lib/user-credentials";

interface UserCredentialsDialogProps {
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function UserCredentialsDialog({
  trigger,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: UserCredentialsDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;

  const [hasCreds, setHasCreds] = useState(() => {
    return Boolean(getStoredGeminiApiKey() || getStoredYoutubeCookies());
  });

  const refreshState = () => {
    setHasCreds(Boolean(getStoredGeminiApiKey() || getStoredYoutubeCookies()));
  };

  const handleOpenChange = (v: boolean) => {
    if (!isControlled) {
      setInternalOpen(v);
    }
    controlledOnOpenChange?.(v);
    refreshState();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger ? (
          trigger
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs h-8 px-2 sm:px-2.5 border-dashed hover:border-brand/40"
            title="Custom Gemini API Key & YouTube Cookies"
          >
            <KeyRound className="size-3.5 text-brand shrink-0" />
            <span className="hidden md:inline">Keys & Cookies</span>
            {hasCreds && (
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            )}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl max-w-[95vw] max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="p-6 pb-4 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-5 text-brand shrink-0" />
            Custom API Keys & YouTube Cookies
          </DialogTitle>
          <DialogDescription className="text-xs">
            Configure your personal Gemini API key and YouTube cookies. Saved directly in your browser&apos;s local storage.
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-6 min-w-0">
          <UserCredentialsCard compact onSaved={() => { refreshState(); handleOpenChange(false); }} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
