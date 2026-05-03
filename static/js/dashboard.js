/**
 * dashboard.js — Dashboard page logic
 * Loads stats, charts, project list, and recent tasks
 */

document.addEventListener('DOMContentLoaded', async () => {
  // Auth guard
  const user = await requireAuth();
  if (!user) return;

  // Set user info in sidebar
  document.getElementById('sidebar-user-name').textContent = user.name;
  document.getElementById('sidebar-user-email').textContent = user.email;
  document.getElementById('sidebar-user-avatar').textContent = initials(user.name);

  // Load sidebar projects
  await loadSidebarProjects();

  // Load dashboard data
  await Promise.all([
    loadStats(),
    loadProjects()
  ]);

  // New project modal
  document.getElementById('new-project-btn').addEventListener('click', () => {
    document.getElementById('project-form').reset();
    hideAlert(document.getElementById('project-alert'));
    Modal.open('project-modal-overlay');
  });

  document.getElementById('project-form').addEventListener('submit', handleCreateProject);
});


// ── Load dashboard stats ──────────────────────────

async function loadStats() {
  const statsArea = document.getElementById('stats-area');
  statsArea.innerHTML = `<div class="page-loading"><span class="spinner"></span> Loading stats…</div>`;

  try {
    const stats = await API.getDashboardStats();
    renderStats(stats);
  } catch (err) {
    statsArea.innerHTML = `<div class="empty-state"><div class="empty-state-icon">⚠️</div><p>Could not load stats</p></div>`;
  }
}

function renderStats(stats) {
  const statsArea = document.getElementById('stats-area');
  const total = stats.total_tasks;

  statsArea.innerHTML = `
    <!-- Stat Cards -->
    <div class="stats-grid">
      <div class="stat-card total">
        <div class="stat-icon">📋</div>
        <div class="stat-value">${total}</div>
        <div class="stat-label">Total Tasks</div>
      </div>
      <div class="stat-card todo">
        <div class="stat-icon">🔵</div>
        <div class="stat-value">${stats.by_status.todo || 0}</div>
        <div class="stat-label">To Do</div>
      </div>
      <div class="stat-card progress">
        <div class="stat-icon">⚡</div>
        <div class="stat-value">${stats.by_status.inprogress || 0}</div>
        <div class="stat-label">In Progress</div>
      </div>
      <div class="stat-card done">
        <div class="stat-icon">✅</div>
        <div class="stat-value">${stats.by_status.done || 0}</div>
        <div class="stat-label">Completed</div>
      </div>
    </div>

    <!-- Charts Row -->
    <div class="dashboard-grid" style="margin-bottom:28px">
      <div class="dashboard-card">
        <div class="dashboard-card-header">
          <h3>Tasks by Status</h3>
          ${stats.overdue > 0 ? `<span class="badge badge-priority-high">⚠ ${stats.overdue} Overdue</span>` : ''}
        </div>
        <div class="dashboard-card-body">
          ${renderStatusBars(stats.by_status, total)}
        </div>
      </div>
      <div class="dashboard-card">
        <div class="dashboard-card-header">
          <h3>Tasks per Member</h3>
          <span style="font-size:0.78rem;color:var(--text-dim)">${stats.tasks_per_user.length} assigned</span>
        </div>
        <div class="dashboard-card-body">
          ${renderUserTasks(stats.tasks_per_user)}
        </div>
      </div>
    </div>

    <!-- Recent Tasks -->
    <div class="dashboard-card">
      <div class="dashboard-card-header">
        <h3>Recent Tasks</h3>
        <span style="font-size:0.78rem;color:var(--text-dim)">${stats.projects_count} project${stats.projects_count !== 1 ? 's' : ''}</span>
      </div>
      <div class="dashboard-card-body">
        ${renderRecentTasks(stats.recent_tasks)}
      </div>
    </div>
  `;

  // Animate bars after render
  setTimeout(() => {
    document.querySelectorAll('.status-bar-fill').forEach(el => {
      el.style.width = el.dataset.width;
    });
  }, 50);
}

function renderStatusBars(byStatus, total) {
  if (total === 0) {
    return `<div class="empty-state" style="padding:24px 0"><div class="empty-state-icon" style="font-size:2rem">📊</div><p>No tasks yet</p></div>`;
  }

  const bars = [
    { key: 'todo', label: 'To Do', cls: 'todo' },
    { key: 'inprogress', label: 'In Progress', cls: 'inprogress' },
    { key: 'done', label: 'Done', cls: 'done' }
  ];

  return `<div class="status-bars">` + bars.map(b => {
    const count = byStatus[b.key] || 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return `
      <div class="status-bar-row">
        <div class="status-bar-label">${b.label}</div>
        <div class="status-bar-track">
          <div class="status-bar-fill ${b.cls}" style="width:0" data-width="${pct}%"></div>
        </div>
        <div class="status-bar-count">${count}</div>
      </div>
    `;
  }).join('') + `</div>`;
}

function renderUserTasks(taskPerUser) {
  if (taskPerUser.length === 0) {
    return `<div class="empty-state" style="padding:24px 0"><div class="empty-state-icon" style="font-size:2rem">👥</div><p>No assigned tasks yet</p></div>`;
  }
  return taskPerUser.map(u => `
    <div class="user-task-row">
      <div class="user-task-avatar">${initials(u.name)}</div>
      <div class="user-task-name">${escHtml(u.name)}</div>
      <div class="user-task-count">${u.count}</div>
    </div>
  `).join('');
}

function renderRecentTasks(tasks) {
  if (tasks.length === 0) {
    return `<div class="empty-state" style="padding:24px 0"><div class="empty-state-icon" style="font-size:2rem">🗒️</div><p>No tasks yet</p></div>`;
  }
  return tasks.map(t => `
    <div class="recent-task-row">
      <div>${priorityBadge(t.priority)}</div>
      <div class="recent-task-title">${escHtml(t.title)}</div>
      <div class="recent-task-project">
        <a href="/project/${t.project_id}" style="color:var(--blue);font-size:0.8rem">${escHtml(t.project_name)}</a>
      </div>
      ${statusBadge(t.status)}
      <div class="task-due-date">
        ${t.due_date ? `📅 ${formatDate(t.due_date)}` : ''}
      </div>
    </div>
  `).join('');
}


// ── Load project cards ────────────────────────────

async function loadProjects() {
  const grid = document.getElementById('projects-grid');
  grid.innerHTML = `<div class="page-loading"><span class="spinner"></span></div>`;

  try {
    const projects = await API.getProjects();
    if (projects.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;padding:60px 20px">
          <div class="empty-state-icon">🚀</div>
          <h3>No projects yet</h3>
          <p>Create your first project to start managing tasks with your team.</p>
          <button class="btn btn-primary" onclick="document.getElementById('new-project-btn').click()">
            + Create Project
          </button>
        </div>
      `;
      return;
    }

    grid.innerHTML = projects.map(p => renderProjectCard(p)).join('');
  } catch (err) {
    grid.innerHTML = `<p style="color:var(--text-muted);padding:16px">Failed to load projects.</p>`;
  }
}

function renderProjectCard(p) {
  return `
    <div class="project-card" onclick="window.location.href='/project/${p.id}'">
      <div class="project-card-header">
        <div class="project-card-icon">📁</div>
        <span class="role-badge ${p.role}">${p.role}</span>
      </div>
      <div class="project-card-name">${escHtml(p.name)}</div>
      <div class="project-card-desc">${escHtml(p.description) || '<em style="color:var(--text-dim)">No description</em>'}</div>
      <div class="project-card-meta">
        <div class="project-meta-item">👥 ${p.member_count} member${p.member_count !== 1 ? 's' : ''}</div>
        <div class="project-meta-item">📋 ${p.task_count} task${p.task_count !== 1 ? 's' : ''}</div>
        <div class="project-meta-item">by ${escHtml(p.creator_name)}</div>
      </div>
    </div>
  `;
}


// ── Create Project ────────────────────────────────

async function handleCreateProject(e) {
  e.preventDefault();
  const btn = document.getElementById('create-project-btn');
  const alert = document.getElementById('project-alert');

  const name = document.getElementById('project-name').value.trim();
  const description = document.getElementById('project-description').value.trim();

  if (!name) {
    showAlert(alert, 'Project name is required.');
    return;
  }

  setLoading(btn, true);
  hideAlert(alert);

  try {
    await API.createProject({ name, description });
    Modal.close('project-modal-overlay');
    Toast.success('Project created!');
    await Promise.all([loadStats(), loadProjects(), loadSidebarProjects()]);
  } catch (err) {
    showAlert(alert, err.message);
  } finally {
    setLoading(btn, false);
  }
}
