const BASE = '/api/v1';

export function getToken() {
  return localStorage.getItem('zy_token') || '';
}

export function setToken(token) {
  if (token) localStorage.setItem('zy_token', token);
  else localStorage.removeItem('zy_token');
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem('zy_user') || 'null');
  } catch {
    return null;
  }
}

export function setUser(user) {
  if (user) localStorage.setItem('zy_user', JSON.stringify(user));
  else localStorage.removeItem('zy_user');
}

/** 统一请求封装：自动带 token、统一错误码提示 */
export async function request(path, { method = 'GET', body, query } = {}) {
  const url = new URL(BASE + path, window.location.origin);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    });
  }
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const err = new Error(payload?.error?.message || `请求失败（${res.status}）`);
    err.code = payload?.error?.code || 'HTTP_ERROR';
    err.status = res.status;
    if (res.status === 401) {
      setToken(null);
      if (window.location.hash !== '#/login') window.location.hash = '#/login';
    }
    throw err;
  }
  return payload?.data ?? payload;
}

export const api = {
  login: (account, password) => request('/auth/admin/login', { method: 'POST', body: { account, password } }),
  me: () => request('/me'),

  venues: () => request('/admin/venues'),
  createVenue: (body) => request('/admin/venues', { method: 'POST', body }),
  updateVenue: (id, body) => request(`/admin/venues/${id}`, { method: 'PATCH', body }),
  maintenance: (id) => request(`/admin/venues/${id}/maintenance-windows`),
  addMaintenance: (id, body) => request(`/admin/venues/${id}/maintenance-windows`, { method: 'POST', body }),
  removeMaintenance: (mwId) => request(`/admin/maintenance-windows/${mwId}`, { method: 'DELETE' }),
  qrToken: (id) => request(`/admin/venues/${id}/qr-token`, { method: 'POST' }),
  templates: (id) => request(`/admin/venues/${id}/open-templates`),
  saveTemplates: (id, templates) => request(`/admin/venues/${id}/open-templates`, { method: 'PUT', body: { templates } }),

  approvals: (status = 'PENDING') => request('/admin/approvals', { query: { status } }),
  approve: (id, note) => request(`/admin/approvals/${id}/approve`, { method: 'POST', body: { note } }),
  reject: (id, note) => request(`/admin/approvals/${id}/reject`, { method: 'POST', body: { note } }),

  users: (query) => request('/admin/users', { query }),
  setRole: (id, role) => request(`/admin/users/${id}/role`, { method: 'POST', body: { role } }),
  disableUser: (id) => request(`/admin/users/${id}/disable`, { method: 'POST' }),
  revealPhone: (id) => request(`/admin/users/${id}/reveal-phone`, { method: 'POST' }),
  userResources: (id) => request(`/admin/users/${id}/resources`),
  bindResources: (id, resourceIds) =>
    request(`/admin/users/${id}/resources`, { method: 'POST', body: { resource_ids: resourceIds } }),

  rules: () => request('/admin/rules'),
  updateRules: (rules) => request('/admin/rules', { method: 'PUT', body: { rules } }),

  adminBookings: (query) => request('/admin/bookings', { query }),
  adminCheckin: (id, remark) => request(`/admin/bookings/${id}/checkin`, { method: 'POST', body: { remark } }),
  adminCancelBooking: (id) => request(`/admin/bookings/${id}/cancel`, { method: 'POST', body: {} }),

  appeals: (status = 'PENDING_REVIEW') => request('/admin/appeals', { query: { status } }),
  approveAppeal: (id, note) => request(`/admin/appeals/${id}/approve`, { method: 'POST', body: { note } }),
  rejectAppeal: (id, note) => request(`/admin/appeals/${id}/reject`, { method: 'POST', body: { note } }),

  noShows: (query) => request('/admin/no-shows', { query }),
  utilization: (query) => request('/admin/utilization', { query }),
  logs: (query) => request('/admin/operation-logs', { query }),

  createExport: (type, params) => request('/admin/exports', { method: 'POST', body: { type, params } }),
  downloadExport: async (url) => {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error('下载失败');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'export.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  },
};
