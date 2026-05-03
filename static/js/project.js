/**
 * project.js — Project detail page (Kanban board, members, tasks CRUD)
 */

let currentProjectId = null;
let currentRole = null;
let currentUser = null;
let allMembers = [];
let allTasks = [];
let editingTaskId = null;

document.addEventListener('DOMContentLoaded', async () => {
  // Auth guard
  currentUser = await requireAuth();
  if (!currentUser) return;

  // Set user info in sidebar
  document.getElementById('sidebar-user-name').textContent = currentUser.name;
  document.getElementById('sidebar-user-email').textContent = currentUser.email;
  document.getElementById('sidebar-user-avatar').textContent = initials(currentUser.name);

  // Get project ID and role from page data attributes
  const pageEl = document.getElementById('project-page-data');
  currentProjectId = parseInt(pageEl.dataset.projectId);
  currentRole = pageEl.dataset.role;

  // Load sidebar projects
  await loadSidebarProjects(currentProjectId);

  // Load page data
  await Promise.all([loadTasks(), loadMembers()]);

  // Tab switching
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
    });
  });

  // Show/hide admin-only buttons
  if (currentRole === 'admin') {
    document.querySelectorAll('.admin-only').forEach(el => el.style.display = '');
  }

  // New task button
  document.getElementById('new-task-btn')?.addEventListener('click', openNewTaskModal);

  // Task form submit
  document.getElementById('task-form')?.addEventListener('submit', handleSaveTask);

  // Add member form
  document.getElementById('add-member-form')?.addEventListener('submit', handleAddMember);

  // Task filter listeners
  document.getElementById('filter-status')?.addEventListener('change', renderKanban);
  document.getElementById('filter-priority')?.addEventListener('change', renderKanban);
  document.getElementById('search-tasks')?.addEventListener('input', renderKanban);

  // Delete project button
  document.getElementById('delete-project-btn')?.addEventListener('click', handleDeleteProject);
});


// ── Load Tasks ────────────────────────────────────

async function loadTasks() {
  const board = document.getElementById('kanban-board');
  board.innerHTML = `<div class="page-loading" style="grid-column:1/-1"><span class="spinner"></span> Loading tasks…</div>`;

  try {
    allTasks = await API.getTasks(currentProjectId);
    renderKanban();
  } catch (err) {
    board.innerHTML = `<div style="grid-column:1/-1;color:var(--text-muted);padding:16px">Failed to load tasks.</div>`;
  }
}


// ── Render Kanban Board ───────────────────────────

function renderKanban() {
  const board = document.getElementById('kanban-board');
  const filterStatus = document.getElementById('filter-status')?.value || '';
  const filterPriority = document.getElementById('filter-priority')?.value || '';
  const searchQuery = (document.getElementById('search-tasks')?.value || '').toLowerCase();

  // Filter tasks
  let filtered = allTasks.filter(t => {
    if (filterStatus && t.status !== filterStatus) return false;
    if (filterPriority && t.priority !== filterPriority) return false;
    if (searchQuery && !t.title.toLowerCase().includes(searchQuery) &&
        !(t.description || '').toLowerCase().includes(searchQuery)) return false;
    return true;
  });

  const columns = [
    { key: 'todo', label: 'To Do', cls: 'col-todo' },
    { key: 'inprogress', label: 'In Progress', cls: 'col-inprogress' },
    { key: 'done', label: 'Done', cls: 'col-done' }
  ];

  board.innerHTML = columns.map(col => {
    const colTasks = filtered.filter(t => t.status === col.key);
    return `
      <div class="kanban-column ${col.cls}">
        <div class="kanban-column-header">
          <div class="kanban-column-title">
            <div class="column-dot"></div>
            ${col.label}
          </div>
          <span class="column-count">${colTasks.length}</span>
        </div>
        <div class="kanban-column-body">
          ${colTasks.length === 0
            ? `<div class="empty-state" style="padding:24px 12px">
                <div class="empty-state-icon" style="font-size:1.8rem">📭</div>
                <p style="font-size:0.8rem">No tasks here</p>
               </div>`
            : colTasks.map(t => renderTaskCard(t)).join('')
          }
        </div>
      </div>
    `;
  }).join('');

  // Attach click handlers to task cards
  board.querySelectorAll('.task-card').forEach(card => {
    card.addEventListener('click', () => openTaskDetail(parseInt(card.dataset.taskId)));
  });
}

function renderTaskCard(task) {
  const overdueTag = task.is_overdue ? `<span class="badge badge-overdue">Overdue</span>` : '';
  const assigneeHtml = task.assigned_user_name && task.assigned_user_name !== 'Unassigned'
    ? `<div class="task-assignee" title="${escHtml(task.assigned_user_name)}">${initials(task.assigned_user_name)}</div>`
    : `<div class="task-assignee" style="background:var(--surface-3);color:var(--text-dim)" title="Unassigned">—</div>`;

  return `
    <div class="task-card priority-${task.priority} ${task.is_overdue ? 'overdue' : ''}"
         data-task-id="${task.id}">
      <div class="task-card-top">
        <div class="task-card-title">${escHtml(task.title)}</div>
        ${assigneeHtml}
      </div>
      ${task.description ? `<div class="task-card-desc">${escHtml(task.description)}</div>` : ''}
      <div class="task-card-footer">
        <div class="task-card-badges">
          ${priorityBadge(task.priority)}
          ${overdueTag}
        </div>
        ${task.due_date ? `<div class="task-due-date">📅 ${formatDate(task.due_date)}</div>` : ''}
      </div>
    </div>
  `;
}


// ── Task Detail / Edit Modal ──────────────────────

async function openTaskDetail(taskId) {
  const task = allTasks.find(t => t.id === taskId);
  if (!task) return;

  editingTaskId = taskId;

  const isAdmin = currentRole === 'admin';
  const isOwner = task.user_id === currentUser.id;
  const canEdit = isAdmin;
  const canUpdateStatus = isAdmin || isOwner;

  const modalBody = document.getElementById('task-detail-body');
  const modalTitle = document.getElementById('task-detail-title');

  modalTitle.textContent = 'Task Details';

  if (canEdit) {
    // Show full edit form for admins
    renderTaskEditForm(task, modalBody);
  } else if (canUpdateStatus) {
    // Show limited view with status update for members
    renderTaskMemberView(task, modalBody);
  } else {
    renderTaskReadOnly(task, modalBody);
  }

  Modal.open('task-detail-overlay');
}

function renderTaskEditForm(task, container) {
  container.innerHTML = `
    <div id="task-edit-alert" class="alert"></div>
    <div class="form-group">
      <label>Title</label>
      <input type="text" id="edit-title" class="form-control" value="${escHtml(task.title)}" placeholder="Task title">
    </div>
    <div class="form-group">
      <label>Description</label>
      <textarea id="edit-description" class="form-control">${escHtml(task.description || '')}</textarea>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>Due Date</label>
        <input type="date" id="edit-due-date" class="form-control" value="${task.due_date || ''}">
      </div>
      <div class="form-group">
        <label>Priority</label>
        <select id="edit-priority" class="form-control">
          <option value="low" ${task.priority==='low'?'selected':''}>Low</option>
          <option value="medium" ${task.priority==='medium'?'selected':''}>Medium</option>
          <option value="high" ${task.priority==='high'?'selected':''}>High</option>
        </select>
      </div>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>Status</label>
        <select id="edit-status" class="form-control">
          <option value="todo" ${task.status==='todo'?'selected':''}>To Do</option>
          <option value="inprogress" ${task.status==='inprogress'?'selected':''}>In Progress</option>
          <option value="done" ${task.status==='done'?'selected':''}>Done</option>
        </select>
      </div>
      <div class="form-group">
        <label>Assign To</label>
        <select id="edit-assignee" class="form-control">
          <option value="">Unassigned</option>
          ${allMembers.map(m => `<option value="${m.user_id}" ${task.user_id===m.user_id?'selected':''}>${escHtml(m.user_name)}</option>`).join('')}
        </select>
      </div>
    </div>
    <div style="display:flex;gap:10px;margin-top:16px;justify-content:space-between">
      <button class="btn btn-danger btn-sm" onclick="handleDeleteTask(${task.id})">🗑 Delete</button>
      <div style="display:flex;gap:8px">
        <button class="btn btn-ghost" onclick="Modal.close('task-detail-overlay')">Cancel</button>
        <button class="btn btn-primary" id="save-task-edit-btn" onclick="handleUpdateTask(${task.id})">Save Changes</button>
      </div>
    </div>
  `;
}

function renderTaskMemberView(task, container) {
  container.innerHTML = `
    <div class="task-detail-header">
      <div class="task-detail-priority-dot" style="background:${task.priority==='high'?'var(--red)':task.priority==='medium'?'var(--accent)':'var(--green)'}"></div>
      <div>
        <h3 style="font-size:1.05rem;margin-bottom:4px">${escHtml(task.title)}</h3>
        ${task.description ? `<p style="color:var(--text-muted);font-size:0.875rem">${escHtml(task.description)}</p>` : ''}
      </div>
    </div>
    <div class="task-detail-meta">
      <div class="meta-item"><label>Priority</label>${priorityBadge(task.priority)}</div>
      <div class="meta-item"><label>Due Date</label><span>${formatDate(task.due_date)}</span></div>
      <div class="meta-item"><label>Assigned To</label><span>${escHtml(task.assigned_user_name)}</span></div>
      <div class="meta-item"><label>Project</label><span>${escHtml(task.project_name)}</span></div>
    </div>
    <div class="form-group">
      <label>Update Status</label>
      <div id="task-edit-alert" class="alert"></div>
      <select id="member-status" class="form-control">
        <option value="todo" ${task.status==='todo'?'selected':''}>To Do</option>
        <option value="inprogress" ${task.status==='inprogress'?'selected':''}>In Progress</option>
        <option value="done" ${task.status==='done'?'selected':''}>Done</option>
      </select>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">
      <button class="btn btn-ghost" onclick="Modal.close('task-detail-overlay')">Cancel</button>
      <button class="btn btn-primary" onclick="handleMemberStatusUpdate(${task.id})">Update Status</button>
    </div>
  `;
}

function renderTaskReadOnly(task, container) {
  container.innerHTML = `
    <div class="task-detail-meta">
      <div class="meta-item"><label>Title</label><span>${escHtml(task.title)}</span></div>
      <div class="meta-item"><label>Priority</label>${priorityBadge(task.priority)}</div>
      <div class="meta-item"><label>Status</label>${statusBadge(task.status)}</div>
      <div class="meta-item"><label>Due Date</label><span>${formatDate(task.due_date)}</span></div>
    </div>
    ${task.description ? `<p style="color:var(--text-muted);font-size:0.875rem;margin-top:8px">${escHtml(task.description)}</p>` : ''}
    <div style="display:flex;justify-content:flex-end;margin-top:16px">
      <button class="btn btn-ghost" onclick="Modal.close('task-detail-overlay')">Close</button>
    </div>
  `;
}


// ── Save / Update Task ────────────────────────────

async function handleUpdateTask(taskId) {
  const btn = document.getElementById('save-task-edit-btn');
  const alertEl = document.getElementById('task-edit-alert');

  const payload = {
    title: document.getElementById('edit-title')?.value.trim(),
    description: document.getElementById('edit-description')?.value.trim(),
    due_date: document.getElementById('edit-due-date')?.value || null,
    priority: document.getElementById('edit-priority')?.value,
    status: document.getElementById('edit-status')?.value,
    user_id: document.getElementById('edit-assignee')?.value
      ? parseInt(document.getElementById('edit-assignee').value)
      : null
  };

  if (!payload.title) {
    showAlert(alertEl, 'Title is required.');
    return;
  }

  setLoading(btn, true);
  try {
    const updated = await API.updateTask(taskId, payload);
    // Update local array
    const idx = allTasks.findIndex(t => t.id === taskId);
    if (idx !== -1) allTasks[idx] = updated;
    renderKanban();
    Modal.close('task-detail-overlay');
    Toast.success('Task updated!');
  } catch (err) {
    showAlert(alertEl, err.message);
  } finally {
    setLoading(btn, false);
  }
}

async function handleMemberStatusUpdate(taskId) {
  const alertEl = document.getElementById('task-edit-alert');
  const status = document.getElementById('member-status')?.value;

  try {
    const updated = await API.updateTask(taskId, { status });
    const idx = allTasks.findIndex(t => t.id === taskId);
    if (idx !== -1) allTasks[idx] = updated;
    renderKanban();
    Modal.close('task-detail-overlay');
    Toast.success('Status updated!');
  } catch (err) {
    showAlert(alertEl, err.message);
  }
}

async function handleDeleteTask(taskId) {
  if (!confirm('Delete this task? This cannot be undone.')) return;
  try {
    await API.deleteTask(taskId);
    allTasks = allTasks.filter(t => t.id !== taskId);
    renderKanban();
    Modal.close('task-detail-overlay');
    Toast.success('Task deleted.');
  } catch (err) {
    Toast.error(err.message);
  }
}


// ── New Task Modal ────────────────────────────────

function openNewTaskModal() {
  editingTaskId = null;
  document.getElementById('task-form').reset();
  hideAlert(document.getElementById('task-alert'));

  // Populate assignee dropdown from members
  const assigneeSelect = document.getElementById('task-assignee');
  assigneeSelect.innerHTML = `<option value="">Unassigned</option>` +
    allMembers.map(m => `<option value="${m.user_id}">${escHtml(m.user_name)}</option>`).join('');

  Modal.open('task-modal-overlay');
}

async function handleSaveTask(e) {
  e.preventDefault();
  const btn = document.getElementById('save-task-btn');
  const alertEl = document.getElementById('task-alert');

  const payload = {
    title: document.getElementById('task-title').value.trim(),
    description: document.getElementById('task-description').value.trim(),
    due_date: document.getElementById('task-due-date').value || null,
    priority: document.getElementById('task-priority').value,
    status: document.getElementById('task-status').value,
    user_id: document.getElementById('task-assignee').value
      ? parseInt(document.getElementById('task-assignee').value)
      : null
  };

  if (!payload.title) {
    showAlert(alertEl, 'Task title is required.');
    return;
  }

  setLoading(btn, true);
  hideAlert(alertEl);

  try {
    const task = await API.createTask(currentProjectId, payload);
    allTasks.unshift(task);
    renderKanban();
    Modal.close('task-modal-overlay');
    Toast.success('Task created!');
  } catch (err) {
    showAlert(alertEl, err.message);
  } finally {
    setLoading(btn, false);
  }
}


// ── Members ───────────────────────────────────────

async function loadMembers() {
  const grid = document.getElementById('members-grid');
  if (!grid) return;

  try {
    allMembers = await API.getMembers(currentProjectId);
    renderMembers();
  } catch (err) {
    grid.innerHTML = `<p style="color:var(--text-muted)">Failed to load members.</p>`;
  }
}

function renderMembers() {
  const grid = document.getElementById('members-grid');
  if (!grid) return;

  if (allMembers.length === 0) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-state-icon">👥</div><p>No members yet</p></div>`;
    return;
  }

  grid.innerHTML = allMembers.map(m => `
    <div class="member-card">
      <div class="member-avatar">${initials(m.user_name)}</div>
      <div class="member-info">
        <div class="member-name">${escHtml(m.user_name)}</div>
        <div class="member-email">${escHtml(m.user_email)}</div>
      </div>
      <span class="role-badge ${m.role}">${m.role}</span>
      ${currentRole === 'admin' && m.user_id !== currentUser.id
        ? `<button class="btn btn-icon btn-ghost" title="Remove" onclick="handleRemoveMember(${m.user_id}, '${escHtml(m.user_name)}')">✕</button>`
        : ''}
    </div>
  `).join('');
}

async function handleAddMember(e) {
  e.preventDefault();
  const btn = document.getElementById('add-member-btn');
  const alertEl = document.getElementById('add-member-alert');
  const email = document.getElementById('member-email').value.trim();
  const role = document.getElementById('member-role').value;

  if (!email) {
    showAlert(alertEl, 'Email is required.');
    return;
  }

  setLoading(btn, true);
  hideAlert(alertEl);

  try {
    const membership = await API.addMember(currentProjectId, { email, role });
    allMembers.push(membership);
    renderMembers();
    document.getElementById('add-member-form').reset();
    Toast.success(`${membership.user_name} added to project!`);
  } catch (err) {
    showAlert(alertEl, err.message);
  } finally {
    setLoading(btn, false);
  }
}

async function handleRemoveMember(userId, userName) {
  if (!confirm(`Remove ${userName} from this project?`)) return;
  try {
    await API.removeMember(currentProjectId, userId);
    allMembers = allMembers.filter(m => m.user_id !== userId);
    renderMembers();
    // Re-render kanban (tasks assigned to removed user become "unassigned" visually after reload)
    await loadTasks();
    Toast.success(`${userName} removed.`);
  } catch (err) {
    Toast.error(err.message);
  }
}


// ── Delete Project ────────────────────────────────

async function handleDeleteProject() {
  const name = document.getElementById('project-name-display')?.textContent || 'this project';
  if (!confirm(`Delete "${name}"? All tasks will be permanently deleted.`)) return;

  try {
    await API.deleteProject(currentProjectId);
    Toast.success('Project deleted.');
    setTimeout(() => { window.location.href = '/dashboard'; }, 800);
  } catch (err) {
    Toast.error(err.message);
  }
}
