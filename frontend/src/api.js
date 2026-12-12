import axios from 'axios';
import Cookies from 'js-cookie';

export const BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '');
export const apiFetch = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 60000, // Render free tier can take ~50s to wake up
});

const cookieOpts = () => ({ sameSite: 'Lax', secure: window.location.protocol === 'https:' });
export const getAccessToken = () => Cookies.get('jwt_token');
export const getRefreshToken = () => Cookies.get('refresh_token');
export const saveTokens = d => {
  if (d.access) Cookies.set('jwt_token', d.access, cookieOpts());
  if (d.refresh) Cookies.set('refresh_token', d.refresh, { ...cookieOpts(), expires: 7 });
};
export const clearTokens = () => {
  Cookies.remove('jwt_token');
  Cookies.remove('refresh_token');
};

apiFetch.interceptors.request.use(c => {
  const t = getAccessToken();
  if (t) c.headers.Authorization = `Bearer ${t}`;
  return c;
});

// Access tokens last 30 minutes. On a 401, silently use the refresh token once,
// then retry the original request. If that fails, clear the dead session.
let refreshing = null;
apiFetch.interceptors.response.use(
  r => r,
  async error => {
    const original = error.config;
    const status = error.response?.status;
    const isAuthCall = original?.url?.includes('/api/token/');
    if (status === 401 && original && !original._retry && !isAuthCall) {
      original._retry = true;
      const refresh = getRefreshToken();
      if (refresh) {
        try {
          refreshing = refreshing || axios.post(`${BASE_URL}/api/token/refresh/`, { refresh });
          const { data } = await refreshing;
          saveTokens(data);
          original.headers.Authorization = `Bearer ${data.access}`;
          return apiFetch(original);
        } catch {
          clearTokens();
        } finally {
          refreshing = null;
        }
      } else {
        clearTokens();
      }
    }
    return Promise.reject(error);
  }
);

export const errorText = e => {
  const d = e?.response?.data;
  if (!e?.response) {
    return e?.code === 'ECONNABORTED'
      ? 'The server is taking too long to respond (it may be waking up). Please try again in a minute.'
      : `Cannot reach the backend at ${BASE_URL}. Check that it is running and that CORS_ALLOWED_ORIGINS includes this site's URL.`;
  }
  if (typeof d === 'string') return `Server error (${e.response.status}).`;
  if (d?.detail) return d.detail;
  if (!d) return `Request failed (${e.response.status}).`;
  return Object.entries(d).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' · ');
};
