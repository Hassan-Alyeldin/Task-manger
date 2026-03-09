const user = JSON.parse(localStorage.getItem('user'));
if (!user) window.location.href = 'login.html';
document.getElementById('userName').innerText = `Hello, ${user.name}`;

const today = new Date().toISOString().split('T')[0];
document.getElementById('t-due').setAttribute('min', today);
document.getElementById('log-date').setAttribute('max', today);

let statusChart;

async function updateAll() {
    try {
        const res = await fetch(`/api/dashboard/${user.id}`);
        const data = await res.json();
        
        document.getElementById('m-total').innerText = data.total;
        document.getElementById('m-done').innerText = data.completed;
        document.getElementById('m-over').innerText = data.overdue;
        
        // عرض الساعات بدقة
        const hoursEl = document.getElementById('m-hours');
        if (hoursEl) {
            hoursEl.innerText = parseFloat(data.totalHours || 0).toFixed(1);
        }

        renderChart(data);
        loadTasks();
    } catch (e) { console.error("Update error:", e); }
}

function renderChart(data) {
    const ctx = document.getElementById('statusChart').getContext('2d');
    if (statusChart) statusChart.destroy();
    statusChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Done', 'Other'],
            datasets: [{ data: [data.completed, (data.total - data.completed) || 0], backgroundColor: ['#22c55e', '#4361ee'] }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '80%', plugins: { legend: { position: 'bottom' } } }
    });
}

async function loadTasks() {
    const res = await fetch(`/api/tasks/${user.id}`);
    const tasks = await res.json();
    const list = document.getElementById('taskList');
    const select = document.getElementById('log-task');
    list.innerHTML = ''; select.innerHTML = '<option value="">Select Task</option>';
    tasks.forEach(t => {
        list.innerHTML += `<div class="task-item" onclick='editTask(${JSON.stringify(t)})' style="padding:10px; border-bottom:1px solid #eee; cursor:pointer"><strong>${t.title}</strong><br><small>${t.status}</small></div>`;
        select.innerHTML += `<option value="${t.id}">${t.title}</option>`;
    });
}

async function addLog() {
    const taskId = document.getElementById('log-task').value;
    const hours = document.getElementById('log-hours').value;
    const date = document.getElementById('log-date').value;
    const note = document.getElementById('log-note').value;

    if (!taskId || !hours || !date) return alert("All fields are required!");

    const res = await fetch('/api/logs', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ userId: user.id, taskId, hours, date, note })
    });
    
    if(res.ok) {
        document.getElementById('log-hours').value = '';
        document.getElementById('log-note').value = '';
        updateAll();
    } else {
        const err = await res.json(); alert(err.error);
    }
}

async function saveTask() {
    const id = document.getElementById('editId').value;
    const taskData = {
        userId: user.id, title: document.getElementById('t-title').value,
        description: document.getElementById('t-desc').value, priority: document.getElementById('t-priority').value,
        due_date: document.getElementById('t-due').value, status: document.getElementById('t-status').value
    };
    await fetch(id ? `/api/tasks/${id}` : '/api/tasks', {
        method: id ? 'PUT' : 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(taskData)
    });
    resetForm(); updateAll();
}

function editTask(t) {
    document.getElementById('formTitle').innerText = "Edit Task";
    document.getElementById('editId').value = t.id;
    document.getElementById('t-title').value = t.title;
    document.getElementById('t-desc').value = t.description;
    document.getElementById('t-due').value = t.due_date;
    document.getElementById('t-status').value = t.status;
    document.getElementById('statusDiv').style.display = 'block';
    document.getElementById('delBtn').style.display = 'block';
}

function resetForm() {
    document.getElementById('formTitle').innerText = "Manage Task";
    document.getElementById('editId').value = '';
    document.getElementById('t-title').value = '';
    document.getElementById('t-desc').value = '';
    document.getElementById('statusDiv').style.display = 'none';
    document.getElementById('delBtn').style.display = 'none';
}

async function deleteTask() {
    const id = document.getElementById('editId').value;
    if(confirm("Delete Task?")) {
        await fetch(`/api/tasks/${id}/${user.id}`, { method: 'DELETE' });
        resetForm(); updateAll();
    }
}

function logout() { localStorage.clear(); window.location.href='login.html'; }
updateAll();