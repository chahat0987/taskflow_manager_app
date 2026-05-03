/**
 * app.js — TaskFlow shared utilities
 * API helpers, toast system, modal manager, and shared UI logic
 */

// ─────────────────────────────────────────────
// API Helper
// ─────────────────────────────────────────────

const API = {
  /** Generic fetch wrapper with JSON support */
  async request(method, url, body = null) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin'
    };
    if (body) opts.body = JSON.stringify(body);

    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  },

  get: (url) => API.request('GET', url),
  post: (url, body) => API.request('POST', url, body),
  put: (url, body) => API.request('PUT', url, body),
  delete: (url) => API.request('DELETE', url),

  // Auth
  login: (email, password) => API.post('/api/auth/login', { email, password }),
  signup: (name, email, password) => API.post('/api/auth/signup', { name, email, password }),
  logout: () => API.post('/api/auth/logout'),
  me: () => API.get('/api/auth/me'),

  // Projects
  getProjects: () => API.get('/api/projects'),
  createProject: (data) => API.post('/api/projects', data),
  getProject: (id) => API.get(`/api/projects/${id}`),
  updateProject: (id, data) => API.put(`/api/projects/${id}`, data),
  deleteProject: (id) => API.delete(`/api/projects/${id}`),

  // Members
  getMembers: (pid) => API.get(`/api/projects/${pid}/members`),
  addMember: (pid, data) => API.post(`/api/projects/${pid}/members`, data),
  removeMember: (pid, uid) => API.delete(`/api/projects/${pid}/members/${uid}`),

  // Tasks
  getTasks: (pid) => API.get(`/api/projects/${pid}/tasks`),
  createTask: (pid, data) => API.post(`/api/projects/${pid}/tasks`, data),
  getTask: (tid) => API.get(`/api/tasks/${tid}`),
  updateTask: (tid, data) => API.put(`/api/tasks/${tid}`, data),
  deleteTask: (tid) => API.delete(`/api/tasks/${tid}`),

  // Dashboard
  getDashboardStats: () => API.get('/api/dashboard/stats')
};


// ─────────────────────────────────────────────
// Toast Notifications
// ─────────────────────────────────────────────

const Toast = (() => {
  let container = null;

  function getContainer() {
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    return container;
  }

  function show(message, type = 'info', duration = 3500) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = { success: '✓', error: '✕', info: 'ℹ' };
    toast.innerHTML = `<span>${icons[type] || icons.info}</span><span>${message}</span>`;

    getContainer().appendChild(toast);

    // Auto-remove after duration
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = '0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, duration);
  }

  return {
    success: (msg) => show(msg, 'success'),
    error: (msg) => show(msg, 'error'),
    info: (msg) => show(msg, 'info')
  };
})();


// ─────────────────────────────────────────────
// Modal Manager
// ─────────────────────────────────────────────

const Modal = {
  open(overlayId) {
    const el = document.getElementById(overlayId);
    if (el) {
      el.classList.add('show');
      document.body.style.overflow = 'hidden';
    }
  },

  close(overlayId) {
    const el = document.getElementById(overlayId);
    if (el) {
      el.classList.remove('show');
      document.body.style.overflow = '';
    }
  },

  closeAll() {
    document.querySelectorAll('.modal-overlay.show').forEach(el => {
      el.classList.remove('show');
    });
    document.body.style.overflow = '';
  }
};

// Close modal on overlay background click
document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-overlay')) {
    Modal.closeAll();
  }
});

// Close modal on Escape key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') Modal.closeAll();
});


// ─────────────────────────────────────────────
// UI Utilities
// ─────────────────────────────────────────────

/** Show an error/success alert inside a form */
function showAlert(alertEl, message, type = 'error') {
  alertEl.className = `alert alert-${type} show`;
  alertEl.innerHTML = `<span>${message}</span>`;
}

function hideAlert(alertEl) {
  alertEl.className = 'alert';
  alertEl.textContent = '';
}

/** Get initials from a name */
function initials(name) {
  if (!name) return '?';
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

/** Format a date string nicely */
function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Check if a date is in the past (for overdue highlighting) */
function isPast(dateStr) {
  if (!dateStr) return false;
  return new Date(dateStr) < new Date(new Date().toDateString());
}

/** Set button loading state */
function setLoading(btn, loading, originalText = null) {
  if (loading) {
    btn.dataset.original = btn.innerHTML;
    btn.innerHTML = `<span class="spinner"></span>`;
    btn.disabled = true;
  } else {
    btn.innerHTML = btn.dataset.original || originalText || btn.innerHTML;
    btn.disabled = false;
  }
}

/** Build a status badge HTML */
function statusBadge(status) {
  const labels = { todo: 'To Do', inprogress: 'In Progress', done: 'Done' };
  const colors = {
    todo: 'color:var(--text-muted)',
    inprogress: 'color:var(--accent)',
    done: 'color:var(--green)'
  };
  return `<span style="${colors[status] || ''};font-weight:600;font-size:0.8rem">${labels[status] || status}</span>`;
}

/** Build a priority badge HTML */
function priorityBadge(priority) {
  return `<span class="badge badge-priority-${priority}">${priority}</span>`;
}


// ─────────────────────────────────────────────
// Auth Guard — redirect if not logged in
// ─────────────────────────────────────────────

async function requireAuth() {
  try {
    const user = await API.me();
    return user;
  } catch {
    window.location.href = '/login';
    return null;
  }
}


// ─────────────────────────────────────────────
// Sidebar project list loader (shared)
// ─────────────────────────────────────────────

async function loadSidebarProjects(activeProjectId = null) {
  const container = document.getElementById('sidebar-projects-list');
  if (!container) return;

  try {
    const projects = await API.getProjects();
    if (projects.length === 0) {
      container.innerHTML = `<div style="padding:8px 12px;font-size:0.8rem;color:var(--text-dim)">No projects yet</div>`;
      return;
    }
    container.innerHTML = projects.map(p => `
      <div class="project-nav-item ${activeProjectId == p.id ? 'active' : ''}"
           onclick="window.location.href='/project/${p.id}'">
        <div class="project-dot"></div>
        <span class="project-name-truncated">${escHtml(p.name)}</span>
      </div>
    `).join('');
  } catch {
    container.innerHTML = '';
  }
}


// ─────────────────────────────────────────────
// Logout handler
// ─────────────────────────────────────────────

async function handleLogout() {
  try {
    await API.logout();
  } finally {
    window.location.href = '/login';
  }
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#logout-btn')) handleLogout();
});


// ─────────────────────────────────────────────
// HTML escaping (XSS prevention)
// ─────────────────────────────────────────────

function escHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
