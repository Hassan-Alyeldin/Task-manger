const request = async (url, options = {}) => {
    const res = await fetch(url, {
        ...options,
        headers: {
            ...options.headers,
            'Authorization': `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json'
        }
    });

    if (res.status === 401) {
        signout();
        return;
    }
    return res;
};

const showView = (v) => {
    document.querySelectorAll('section').forEach(s => s.style.display = 'none');
    const target = document.getElementById(`view-${v}`);
    if (target) target.style.display = 'block';
    
    document.querySelectorAll('.menu a').forEach(a => a.classList.remove('active'));
    const link = document.querySelector(`a[onclick*="${v}"]`);
    if (link) link.classList.add('active');

    if (v === 'dash') fetchDashboard();
    if (v === 'tasks') fetchTasks();
    if (v === 'logs') fetchLogs();
};

async function fetchDashboard() {
    const res = await request('/api/dashboard');
    if (!res) return;
    const d = await res.json();
    document.getElementById('d-total').innerText = d.total;
    document.getElementById('d-done').innerText = d.done;
    document.getElementById('d-overdue').innerText = d.overdue;
    document.getElementById('d-hours').innerText = d.total_hours.toFixed(1);
    document.getElementById('d-top-list').innerHTML = d.top_tasks.map(t => `<li>${t.title} <b>(${t.h.toFixed(1)}h)</b></li>`).join('');
}

async function fetchTasks() {
    const res = await request('/api/tasks');
    if (!res) return;
    const tasks = await res.json();
    document.getElementById('taskList').innerHTML = tasks.map(t => `
        <div class="task-card">
            <div style="flex:1">
                <h4>${t.title}</h4>
                <p style="color:#64748b; font-size:0.85rem; margin:5px 0">${t.description || ''}</p>
                <small>📅 ${t.due_date} | ⭐ ${t.priority} | <b>${t.status}</b></small>
            </div>
            <div style="display:flex; gap:5px">
                <button class="btn" style="background:#e0e7ff; color:#4361ee" onclick='openEditModal(${JSON.stringify(t)})'>Edit</button>
                <button class="btn btn-p" onclick="openLogModal(${t.id})">Log</button>
                <button class="btn" style="background:#fee2e2; color:#ef4444" onclick="removeTask(${t.id})">Del</button>
            </div>
        </div>
    `).join('');
}

async function handleAddTask(e) {
    e.preventDefault();
    const payload = {
        title: document.getElementById('t-title').value,
        description: document.getElementById('t-desc').value,
        due_date: document.getElementById('t-due').value,
        priority: document.getElementById('t-priority').value
    };
    const res = await request('/api/tasks', { method: 'POST', body: JSON.stringify(payload) });
    if (res.ok) { e.target.reset(); closeModal(); fetchTasks(); }
}

async function handleEditTask(e) {
    e.preventDefault();
    const id = document.getElementById('edit-id').value;
    const payload = {
        title: document.getElementById('edit-title').value,
        description: document.getElementById('edit-desc').value,
        due_date: document.getElementById('edit-due').value,
        priority: document.getElementById('edit-priority').value,
        status: document.getElementById('edit-status').value
    };
    const res = await request(`/api/tasks/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    if (res.ok) { closeModal(); fetchTasks(); }
}

async function handleLogSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('log-task-id').value;
    const payload = {
        hours: parseFloat(document.getElementById('log-hours').value),
        log_date: document.getElementById('log-date').value,
        note: document.getElementById('log-note').value
    };
    const res = await request(`/api/tasks/${id}/logs`, { method: 'POST', body: JSON.stringify(payload) });
    if (res.ok) { e.target.reset(); closeModal(); showView('logs'); }
    else { const err = await res.json(); alert("Error: " + (err.detail || "Invalid input")); }
}

async function fetchLogs() {
    const res = await request('/api/logs');
    if (!res) return;
    const logs = await res.json();
    document.getElementById('logList').innerHTML = `<table><thead><tr><th>Date</th><th>Task</th><th>Hours</th><th>Note</th></tr></thead><tbody>${logs.map(l => `<tr><td>${l.log_date}</td><td style="color:#4f46e5;font-weight:600">${l.task_name}</td><td>${l.hours}h</td><td>${l.note || '-'}</td></tr>`).join('')}</tbody></table>`;
}

function openEditModal(t) {
    document.getElementById('edit-id').value = t.id;
    document.getElementById('edit-title').value = t.title;
    document.getElementById('edit-desc').value = t.description;
    document.getElementById('edit-due').value = t.due_date;
    document.getElementById('edit-priority').value = t.priority;
    document.getElementById('edit-status').value = t.status;
    document.getElementById('editModal').style.display = 'flex';
}

async function removeTask(id) {
    if (confirm("Delete this task?")) { const res = await request(`/api/tasks/${id}`, { method: 'DELETE' }); if (res.ok) fetchTasks(); }
}

function openTaskModal() { document.getElementById('taskModal').style.display = 'flex'; }
function openLogModal(id) { document.getElementById('log-task-id').value = id; document.getElementById('logModal').style.display = 'flex'; }
function closeModal() { document.querySelectorAll('.modal').forEach(m => m.style.display = 'none'); }
function signout() { localStorage.clear(); location.href = 'login.html'; }

const init = () => {
    const token = localStorage.getItem('token');
    if (!token) signout(); else showView('dash');
};
init();