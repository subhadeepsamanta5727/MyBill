import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { AuthUser } from '../types/api';

const STORAGE_KEY = 'mybill_mobile_session_v1';

const DEFAULT_API_URL = 'http://192.168.29.163:4000';

interface PersistedSession {
  serverUrl: string;
  token: string | null;
  user: AuthUser | null;
}

interface AuthState {
  serverUrl: string;
  token: string | null;
  user: AuthUser | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setServerUrl: (url: string) => Promise<void>;
  setAuth: (token: string, user: AuthUser) => Promise<void>;
  logout: () => Promise<void>;
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '') || DEFAULT_API_URL;
}

async function persist(next: PersistedSession): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  serverUrl: DEFAULT_API_URL,
  token: null,
  user: null,
  hydrated: false,

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedSession>;
        set({
          serverUrl: parsed.serverUrl ? normalizeUrl(parsed.serverUrl) : DEFAULT_API_URL,
          token: parsed.token ?? null,
          user: parsed.user ?? null,
          hydrated: true,
        });
        return;
      }
    } catch {
      // ignore corrupted storage
    }
    set({ hydrated: true });
  },

  setServerUrl: async (url: string) => {
    const clean = normalizeUrl(url);
    set({ serverUrl: clean });
    await persist({ serverUrl: clean, token: get().token, user: get().user });
  },

  setAuth: async (token: string, user: AuthUser) => {
    set({ token, user });
    await persist({ serverUrl: get().serverUrl, token, user });
  },

  logout: async () => {
    set({ token: null, user: null });
    await persist({ serverUrl: get().serverUrl, token: null, user: null });
  },
}));
