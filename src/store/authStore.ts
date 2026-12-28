import { create } from 'zustand';
import { apiClient, ApiResponse } from '../api/client';
import { jwtDecode } from 'jwt-decode';
import { clearKioskGalleryCache } from '../utils/kioskCache';

interface UserAuth {
    token: string;
    role: string;
    fullName: string;
}

interface AuthState {
    user: UserAuth | null;
    isLoading: boolean;
    error: string | null;
    login: (username: string, password: string) => Promise<boolean>;
    logout: () => void;
    checkAuth: () => void;
}

let isRefreshingToken = false;

export const useAuthStore = create<AuthState>((set) => ({
    user: null,
    isLoading: false,
    error: null,

    login: async (username, password) => {
        set({ isLoading: true, error: null });
        try {
            const response = await apiClient.post<ApiResponse<UserAuth>>('/auth/login', { username, password });
            if (response.data.success) {
                const data = response.data.data;
                localStorage.setItem('gym_jwt', data.token);
                localStorage.setItem('gym_role', data.role);
                localStorage.setItem('gym_name', data.fullName);
                set({ user: data, isLoading: false, error: null });
                return true;
            } else {
                set({ error: response.data.message, isLoading: false });
                return false;
            }
        } catch (error: any) {
            set({ error: error.response?.data?.message || 'Login failed', isLoading: false });
            return false;
        }
    },

    logout: () => {
        localStorage.removeItem('gym_jwt');
        localStorage.removeItem('gym_role');
        localStorage.removeItem('gym_name');
        clearKioskGalleryCache();
        set({ user: null });
    },

    checkAuth: () => {
        const token = localStorage.getItem('gym_jwt');
        const role = localStorage.getItem('gym_role');
        const fullName = localStorage.getItem('gym_name');
        if (token) {
            try {
                const decoded: any = jwtDecode(token);
                const expiresAtMs = decoded.exp * 1000;
                const nowMs = Date.now();
                if (expiresAtMs < nowMs) {
                    // Only remove auth keys — never wipe kiosk key, camera prefs, or face cache
                    localStorage.removeItem('gym_jwt');
                    localStorage.removeItem('gym_role');
                    localStorage.removeItem('gym_name');
                    set({ user: null });
                } else {
                    set({ user: { token, role: role || '', fullName: fullName || '' } });

                    // Silently refresh JWT when less than 3 days remain so active sessions stay logged in
                    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
                    if (expiresAtMs - nowMs < threeDaysMs && !isRefreshingToken) {
                        isRefreshingToken = true;
                        apiClient
                            .post<ApiResponse<UserAuth>>('/auth/refresh')
                            .then((res) => {
                                if (res.data.success && res.data.data?.token) {
                                    const fresh = res.data.data;
                                    localStorage.setItem('gym_jwt', fresh.token);
                                    localStorage.setItem('gym_role', fresh.role);
                                    localStorage.setItem('gym_name', fresh.fullName);
                                    set({ user: fresh });
                                }
                            })
                            .catch(() => {
                                // Ignore silent refresh errors (e.g. offline/cold start)
                            })
                            .finally(() => {
                                isRefreshingToken = false;
                            });
                    }
                }
            } catch {
                localStorage.removeItem('gym_jwt');
                localStorage.removeItem('gym_role');
                localStorage.removeItem('gym_name');
                set({ user: null });
            }
        }
    }
}));
