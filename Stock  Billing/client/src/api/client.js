const API_URL = import.meta.env.VITE_API_URL;
const USER_STORAGE_KEY = 'hardware_selected_user';

if (!API_URL) {
  throw new Error('Missing VITE_API_URL environment variable');
}

const BASE_URL = API_URL.replace(/\/+$/, '');

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.userId ? parsed : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  if (!user) {
    localStorage.removeItem(USER_STORAGE_KEY);
  } else {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  }
}

async function request(path, options = {}) {
  const url = `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const storedUser = getStoredUser();

  const headers = {
    'Content-Type': 'application/json',
    ...(storedUser?.userId ? { 'X-User-Id': storedUser.userId } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
  });

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message = data?.error || `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  return data;
}

export const api = {
  getHealth: () => request('/health'),

  getUsers: (includeInactive = false) =>
    request(`/users${includeInactive ? '?includeInactive=true' : ''}`),

  createUser: (payload) =>
    request('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (id, payload) =>
    request(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getProducts: (search = '') => {
    const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return request(`/products${qs}`);
  },

  createProduct: (payload) =>
    request('/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProduct: (id, payload) =>
    request(`/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  restockProduct: (id, quantity) =>
    request(`/products/${id}/restock`, {
      method: 'POST',
      body: JSON.stringify({ quantity }),
    }),

  getOffers: (activeOnly = false) =>
    request(`/offers${activeOnly ? '?active=true' : ''}`),

  createOffer: (payload) =>
    request('/offers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOffer: (id, payload) =>
    request(`/offers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  previewBill: (payload) =>
    request('/bills/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createBill: (payload) =>
    request('/bills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getBills: () => request('/bills'),

  getBill: (id) => request(`/bills/${id}`),

  returnBill: (id) =>
    request(`/bills/${id}/return`, {
      method: 'POST',
    }),

  getLowStockReport: () => request('/reports/low-stock'),

  getTodayReport: () => request('/reports/today'),

  getBestSellersReport: () => request('/reports/best-sellers'),

  getAuditLogs: ({ limit = 100, userId = '' } = {}) => {
    const params = new URLSearchParams();
    params.set('limit', String(limit));
    if (userId) params.set('userId', userId);
    return request(`/audit?${params.toString()}`);
  },
};
