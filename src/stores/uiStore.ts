import { create } from 'zustand';
import type { Recitation } from '../types';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface ToastMessage {
  id: string;
  text: string;
  tone: ToastTone;
}

interface UiStoreState {
  toasts: ToastMessage[];
  authSheetOpen: boolean;
  logoutModalOpen: boolean;
  legalDoc: 'privacy' | 'terms' | null;
  syncModalRecitation: Recitation | null;
  onboardingOpen: boolean;
  sleepOverlayOpen: boolean;
  showToast: (text: string, tone?: ToastTone, durationMs?: number) => void;
  dismissToast: (id: string) => void;
  setAuthSheetOpen: (open: boolean) => void;
  setLogoutModalOpen: (open: boolean) => void;
  setLegalDoc: (doc: 'privacy' | 'terms' | null) => void;
  setSyncModalRecitation: (rec: Recitation | null) => void;
  setOnboardingOpen: (open: boolean) => void;
  setSleepOverlayOpen: (open: boolean) => void;
}

export const useUiStore = create<UiStoreState>((set, get) => ({
  toasts: [],
  authSheetOpen: false,
  logoutModalOpen: false,
  legalDoc: null,
  syncModalRecitation: null,
  onboardingOpen: false,
  sleepOverlayOpen: false,

  showToast: (text, tone = 'info', durationMs = 3600) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
    if (durationMs > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, durationMs);
    }
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  setAuthSheetOpen: (authSheetOpen) => set({ authSheetOpen }),
  setLogoutModalOpen: (logoutModalOpen) => set({ logoutModalOpen }),
  setLegalDoc: (legalDoc) => set({ legalDoc }),
  setSyncModalRecitation: (syncModalRecitation) => set({ syncModalRecitation }),
  setOnboardingOpen: (onboardingOpen) => set({ onboardingOpen }),
  setSleepOverlayOpen: (sleepOverlayOpen) => set({ sleepOverlayOpen }),
}));
