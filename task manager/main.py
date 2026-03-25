from fastapi import FastAPI, HTTPException, Depends, status, Request
from fastapi.exceptions import RequestValidationError # ضفنا دي
from fastapi.responses import JSONResponse # ضفنا دي
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field
from datetime import datetime, timedelta
from jose import jwt
import aiosqlite
import uvicorn
import bcrypt

SECRET_KEY = "taskflow_2026_prod_key"
ALGORITHM = "HS256"
DB_PATH = "taskflow.db"

app = FastAPI()

# الجزء ده عشان يمنع ظهور [object Object] تماماً من ناحية السيرفر
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    errors = exc.errors()
    # بنطلع أول رسالة خطأ واضحة ونبعتها كنص بسيط
    msg = errors[0].get("msg")
    if "at least 6 characters" in msg:
        msg = "Password must be at least 6 characters"
    return JSONResponse(status_code=400, content={"detail": msg})

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/login")

def hash_p(p: str):
    return bcrypt.hashpw(p.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_p(p: str, h: str):
    return bcrypt.checkpw(p.encode('utf-8'), h.encode('utf-8'))

async def get_user(token: str = Depends(oauth2_scheme)):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return int(payload.get("sub"))
    except:
        raise HTTPException(status_code=401, detail="Session Expired")

@app.on_event("startup")
async def init_db():
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, password TEXT)")
        await db.execute("CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT, description TEXT, status TEXT DEFAULT 'To Do', priority TEXT, due_date DATE)")
        await db.execute("CREATE TABLE IF NOT EXISTS time_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, user_id INTEGER, hours REAL, log_date DATE, note TEXT)")
        await db.commit()

class UserReg(BaseModel):
    name: str
    email: EmailStr
    password: str = Field(..., min_length=6)

class TaskIn(BaseModel):
    title: str; description: str = ""; status: str = "To Do"; priority: str = "Medium"; due_date: str

class LogIn(BaseModel):
    hours: float; log_date: str; note: str = ""

@app.post("/api/register")
async def register(u: UserReg):
    async with aiosqlite.connect(DB_PATH) as db:
        try:
            await db.execute("INSERT INTO users (name, email, password) VALUES (?,?,?)", (u.name, u.email, hash_p(u.password)))
            await db.commit()
            return {"ok": True}
        except:
            raise HTTPException(status_code=400, detail="Email already registered")

@app.post("/api/login")
async def login(f: OAuth2PasswordRequestForm = Depends()):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("SELECT * FROM users WHERE email=?", (f.username,)) as c:
            u = await c.fetchone()
            if not u or not verify_p(f.password, u["password"]):
                raise HTTPException(status_code=401, detail="Invalid credentials")
            token = jwt.encode({"sub": str(u["id"]), "exp": datetime.utcnow() + timedelta(hours=24)}, SECRET_KEY, ALGORITHM)
            return {"access_token": token, "token_type": "bearer"}

@app.get("/api/dashboard")
async def dashboard(u_id: int = Depends(get_user)):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("SELECT COUNT(*) as total, SUM(CASE WHEN status='Done' THEN 1 ELSE 0 END) as done, SUM(CASE WHEN status!='Done' AND due_date < DATE('now') THEN 1 ELSE 0 END) as overdue FROM tasks WHERE user_id=?", (u_id,)) as c:
            m = await c.fetchone()
        async with db.execute("SELECT TOTAL(hours) FROM time_logs WHERE user_id=?", (u_id,)) as c:
            th = (await c.fetchone())[0]
        async with db.execute("SELECT t.title, TOTAL(l.hours) as h FROM tasks t LEFT JOIN time_logs l ON t.id = l.task_id WHERE t.user_id=? GROUP BY t.id ORDER BY h DESC LIMIT 5", (u_id,)) as c:
            top = [dict(r) for r in await c.fetchall()]
        return {**dict(m), "total_hours": th, "top_tasks": top}

@app.get("/api/tasks")
async def get_tasks(u_id: int = Depends(get_user)):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("SELECT * FROM tasks WHERE user_id=? ORDER BY id DESC", (u_id,)) as c:
            return [dict(r) for r in await c.fetchall()]

@app.post("/api/tasks")
async def add_task(t: TaskIn, u_id: int = Depends(get_user)):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("INSERT INTO tasks (user_id, title, description, status, priority, due_date) VALUES (?,?,?,?,?,?)", (u_id, t.title, t.description, t.status, t.priority, t.due_date))
        await db.commit()
    return {"ok": True}

@app.put("/api/tasks/{t_id}")
async def edit_task(t_id: int, t: TaskIn, u_id: int = Depends(get_user)):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE tasks SET title=?, description=?, status=?, priority=?, due_date=? WHERE id=? AND user_id=?", (t.title, t.description, t.status, t.priority, t.due_date, t_id, u_id))
        await db.commit()
    return {"ok": True}

@app.delete("/api/tasks/{t_id}")
async def remove_task(t_id: int, u_id: int = Depends(get_user)):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("DELETE FROM tasks WHERE id=? AND user_id=?", (t_id, u_id))
        await db.execute("DELETE FROM time_logs WHERE task_id=?", (t_id,))
        await db.commit()
    return {"ok": True}

@app.get("/api/logs")
async def fetch_logs(u_id: int = Depends(get_user)):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("SELECT l.*, t.title as task_name FROM time_logs l JOIN tasks t ON l.task_id = t.id WHERE l.user_id=? ORDER BY l.log_date DESC", (u_id,)) as c:
            return [dict(r) for r in await c.fetchall()]

@app.post("/api/tasks/{t_id}/logs")
async def create_log(t_id: int, l: LogIn, u_id: int = Depends(get_user)):
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute("SELECT TOTAL(hours) FROM time_logs WHERE user_id=? AND log_date=?", (u_id, l.log_date)) as c:
            day_h = (await c.fetchone())[0]
            if day_h + l.hours > 24:
                raise HTTPException(status_code=400, detail="Daily limit (24h) exceeded!")
        await db.execute("INSERT INTO time_logs (task_id, user_id, hours, log_date, note) VALUES (?,?,?,?,?)", (t_id, u_id, l.hours, l.log_date, l.note))
        await db.commit()
    return {"ok": True}

app.mount("/", StaticFiles(directory="public", html=True), name="static")

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=3000)