const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const app = express();
app.use(express.json());
app.use(express.static('public'));

const db = new sqlite3.Database('./database.db');

db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, password TEXT)");
    db.run("CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT NOT NULL, description TEXT, status TEXT DEFAULT 'To Do', priority TEXT, due_date DATE)");
    db.run("CREATE TABLE IF NOT EXISTS time_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, user_id INTEGER, hours REAL, log_date DATE, note TEXT)");
});

app.post('/api/register', (req, res) => {
    const { name, email, password } = req.body;
    db.run("INSERT INTO users (name, email, password) VALUES (?, ?, ?)", [name, email, password], (err) => {
        if (err) return res.status(400).json({ error: "Email exists" });
        res.json({ success: true });
    });
});

app.post('/api/login', (req, res) => {
    const { email, password } = req.body;
    db.get("SELECT * FROM users WHERE email = ? AND password = ?", [email, password], (err, user) => {
        if (user) res.json({ success: true, user: { id: user.id, name: user.name } });
        else res.status(401).json({ error: "Invalid credentials" });
    });
});

app.get('/api/tasks/:userId', (req, res) => {
    db.all("SELECT * FROM tasks WHERE user_id = ?", [req.params.userId], (err, rows) => res.json(rows || []));
});

app.post('/api/tasks', (req, res) => {
    const { userId, title, description, priority, due_date } = req.body;
    db.run("INSERT INTO tasks (user_id, title, description, priority, due_date) VALUES (?, ?, ?, ?, ?)", 
    [userId, title, description, priority, due_date], () => res.json({ success: true }));
});

app.put('/api/tasks/:id', (req, res) => {
    const { userId, title, description, status, priority, due_date } = req.body;
    db.run("UPDATE tasks SET title=?, description=?, status=?, priority=?, due_date=? WHERE id=? AND user_id=?", 
    [title, description, status, priority, due_date, req.params.id, userId], () => res.json({ success: true }));
});

app.delete('/api/tasks/:id/:userId', (req, res) => {
    db.run("DELETE FROM tasks WHERE id=? AND user_id=?", [req.params.id, req.params.userId], () => res.json({ success: true }));
});

app.post('/api/logs', (req, res) => {
    const { userId, taskId, hours, date, note } = req.body;
    const h = parseFloat(hours);
    db.get("SELECT TOTAL(hours) as dailyTotal FROM time_logs WHERE user_id = ? AND log_date = ?", [userId, date], (err, row) => {
        if ((row?.dailyTotal || 0) + h > 24) return res.status(400).json({ error: "Max 24h per day!" });
        db.run("INSERT INTO time_logs (task_id, user_id, hours, log_date, note) VALUES (?, ?, ?, ?, ?)", [taskId, userId, h, date, note], () => {
            res.json({ success: true });
        });
    });
});

app.get('/api/dashboard/:userId', (req, res) => {
    const u = req.params.userId;
    const qStats = `SELECT 
        (SELECT COUNT(*) FROM tasks WHERE user_id=?) as total,
        (SELECT COUNT(*) FROM tasks WHERE user_id=? AND status='Done') as completed,
        (SELECT TOTAL(hours) FROM time_logs WHERE user_id=?) as totalHours,
        (SELECT COUNT(*) FROM tasks WHERE user_id=? AND status!='Done' AND due_date < date('now')) as overdue`;
    
    db.get(qStats, [u, u, u, u], (err, stats) => {
        res.json({
            total: stats?.total || 0,
            completed: stats?.completed || 0,
            totalHours: stats?.totalHours || 0,
            overdue: stats?.overdue || 0
        });
    });
});

app.listen(3000, () => console.log("Server started on port 3000"));