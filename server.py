import asyncio
import json
import sqlite3
import time
import os
import uuid
from typing import Dict, List
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, UploadFile, File
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse

DB_FILE = os.path.join(os.path.dirname(__file__), "chat.db")

def init_db():
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            session_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            created_at REAL NOT NULL,
            updated_at REAL NOT NULL,
            status TEXT DEFAULT 'active',
            unread_admin INTEGER DEFAULT 0,
            is_subscribed INTEGER DEFAULT 1,
            is_blocked INTEGER DEFAULT 0
        )
    """)

    cursor.execute("PRAGMA table_info(sessions)")
    columns = [col[1] for col in cursor.fetchall()]
    if "is_subscribed" not in columns:
        try:
            cursor.execute("ALTER TABLE sessions ADD COLUMN is_subscribed INTEGER DEFAULT 1")
        except Exception:
            pass
    if "is_blocked" not in columns:
        try:
            cursor.execute("ALTER TABLE sessions ADD COLUMN is_blocked INTEGER DEFAULT 0")
        except Exception:
            pass

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            sender TEXT NOT NULL,
            content TEXT NOT NULL,
            timestamp REAL NOT NULL,
            FOREIGN KEY (session_id) REFERENCES sessions(session_id)
        )
    """)
    conn.commit()
    conn.close()

init_db()

app = FastAPI(title="Trading Channel Live Support Chat Desk - Media Edition")

static_dir = os.path.join(os.path.dirname(__file__), "static")
uploads_dir = os.path.join(static_dir, "uploads")
os.makedirs(uploads_dir, exist_ok=True)

app.mount("/static", StaticFiles(directory=static_dir), name="static")

auto_bot_enabled = True

@app.get("/")
async def get_client_page():
    return FileResponse(os.path.join(static_dir, "index.html"))

@app.get("/admin")
async def get_admin_page():
    return FileResponse(os.path.join(static_dir, "admin.html"))

# Media Upload Endpoint (Images & Voice Notes)
@app.post("/api/upload-media")
async def upload_media(file: UploadFile = File(...)):
    try:
        ext = os.path.splitext(file.filename)[1]
        if not ext:
            if "audio" in (file.content_type or ""):
                ext = ".webm"
            else:
                ext = ".jpg"

        unique_name = f"{int(time.time())}_{uuid.uuid4().hex[:8]}{ext}"
        file_path = os.path.join(uploads_dir, unique_name)

        with open(file_path, "wb") as f:
            content = await file.read()
            f.write(content)

        file_url = f"/static/uploads/{unique_name}"
        return JSONResponse(content={
            "status": "success",
            "url": file_url,
            "filename": unique_name,
            "content_type": file.content_type
        })
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")

class ConnectionManager:
    def __init__(self):
        self.subscriber_sockets: Dict[str, List[WebSocket]] = {}
        self.admin_sockets: List[WebSocket] = []

    async def connect_subscriber(self, session_id: str, websocket: WebSocket):
        await websocket.accept()
        if session_id not in self.subscriber_sockets:
            self.subscriber_sockets[session_id] = []
        self.subscriber_sockets[session_id].append(websocket)

    def disconnect_subscriber(self, session_id: str, websocket: WebSocket):
        if session_id in self.subscriber_sockets:
            if websocket in self.subscriber_sockets[session_id]:
                self.subscriber_sockets[session_id].remove(websocket)

    async def connect_admin(self, websocket: WebSocket):
        await websocket.accept()
        self.admin_sockets.append(websocket)

    def disconnect_admin(self, websocket: WebSocket):
        if websocket in self.admin_sockets:
            self.admin_sockets.remove(websocket)

    async def send_to_subscriber(self, session_id: str, message: dict):
        if session_id in self.subscriber_sockets:
            for ws in list(self.subscriber_sockets[session_id]):
                try:
                    await ws.send_text(json.dumps(message))
                except Exception:
                    self.disconnect_subscriber(session_id, ws)

    async def broadcast_to_all_subscribers(self, message: dict):
        for session_id, ws_list in self.subscriber_sockets.items():
            for ws in list(ws_list):
                try:
                    await ws.send_text(json.dumps(message))
                except Exception:
                    self.disconnect_subscriber(session_id, ws)

    async def broadcast_to_admins(self, message: dict):
        for ws in list(self.admin_sockets):
            try:
                await ws.send_text(json.dumps(message))
            except Exception:
                self.disconnect_admin(ws)

manager = ConnectionManager()

def save_session(session_id: str, name: str):
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    now = time.time()
    cursor.execute("""
        INSERT INTO sessions (session_id, name, created_at, updated_at, status, unread_admin, is_subscribed, is_blocked)
        VALUES (?, ?, ?, ?, 'active', 0, 1, 0)
        ON CONFLICT(session_id) DO UPDATE SET updated_at = ?
    """, (session_id, name, now, now, now))
    conn.commit()
    conn.close()

def save_message(session_id: str, sender: str, content: str):
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    now = time.time()
    cursor.execute("""
        INSERT INTO messages (session_id, sender, content, timestamp)
        VALUES (?, ?, ?, ?)
    """, (session_id, sender, content, now))

    if sender == 'user':
        cursor.execute("UPDATE sessions SET updated_at = ?, unread_admin = unread_admin + 1 WHERE session_id = ?", (now, session_id))
    else:
        cursor.execute("UPDATE sessions SET updated_at = ?, unread_admin = 0 WHERE session_id = ?", (now, session_id))

    conn.commit()
    conn.close()
    return now

def is_user_blocked(session_id: str) -> bool:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("SELECT is_blocked FROM sessions WHERE session_id = ?", (session_id,))
    row = cursor.fetchone()
    conn.close()
    return bool(row and row[0] == 1)

def get_auto_bot_response(text: str) -> str:
    lower = text.lower()
    if any(k in lower for k in ["vip", "fee", "plan", "price", "cost"]):
        return "🤖 [AI ASSISTANT BOT]: Our VIP Trading Signal Group fee is $30/Month or $100 Lifetime. We accept USDT (TRC20), Binance Pay, EasyPaisa. Reply 'BUY' if you want to proceed!"
    elif any(k in lower for k in ["broker", "exness", "register", "link"]):
        return "🤖 [AI ASSISTANT BOT]: Recommended Trading Broker (Low Spreads & Fast Withdrawals): https://exness.com (Partner Code: VIPPRO)."
    elif any(k in lower for k in ["risk", "disclaimer"]):
        return "🤖 [AI ASSISTANT BOT]: Trading involves risk. Never risk more than 1-2% of your capital per trade."
    return ""

@app.get("/api/admin/sessions")
async def get_admin_sessions():
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        SELECT s.session_id, s.name, s.created_at, s.updated_at, s.status, s.unread_admin, s.is_subscribed, s.is_blocked,
               (SELECT content FROM messages WHERE session_id = s.session_id ORDER BY id DESC LIMIT 1) as last_msg
        FROM sessions s
        ORDER BY s.updated_at DESC
    """)
    rows = cursor.fetchall()
    conn.close()
    
    sessions = []
    for r in rows:
        sessions.append({
            "session_id": r[0],
            "name": r[1],
            "created_at": r[2],
            "updated_at": r[3],
            "status": r[4],
            "unread_admin": r[5],
            "is_subscribed": r[6],
            "is_blocked": r[7],
            "last_message": r[8] or ""
        })
    return sessions

@app.get("/api/admin/messages/{session_id}")
async def get_session_messages(session_id: str):
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("UPDATE sessions SET unread_admin = 0 WHERE session_id = ?", (session_id,))
    cursor.execute("SELECT id, session_id, sender, content, timestamp FROM messages WHERE session_id = ? ORDER BY id ASC", (session_id,))
    rows = cursor.fetchall()
    conn.commit()
    conn.close()

    msgs = []
    for r in rows:
        msgs.append({
            "id": r[0],
            "session_id": r[1],
            "sender": r[2],
            "content": r[3],
            "timestamp": r[4]
        })
    return msgs

@app.post("/api/admin/toggle-bot")
async def toggle_auto_bot():
    global auto_bot_enabled
    auto_bot_enabled = not auto_bot_enabled
    return JSONResponse(content={"status": "success", "auto_bot_enabled": auto_bot_enabled})

@app.get("/api/admin/bot-status")
async def get_auto_bot_status():
    return JSONResponse(content={"auto_bot_enabled": auto_bot_enabled})

@app.post("/api/admin/block/{session_id}")
async def block_user_session(session_id: str):
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("UPDATE sessions SET is_blocked = 1 WHERE session_id = ?", (session_id,))
    conn.commit()
    conn.close()
    return JSONResponse(content={"status": "success", "message": "Subscriber blocked."})

@app.delete("/api/admin/chat/{session_id}")
async def delete_chat_session(session_id: str):
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("DELETE FROM messages WHERE session_id = ?", (session_id,))
    cursor.execute("DELETE FROM sessions WHERE session_id = ?", (session_id,))
    conn.commit()
    conn.close()
    
    await manager.broadcast_to_admins({
        "type": "session_deleted",
        "session_id": session_id
    })
    return JSONResponse(content={"status": "success", "message": "Chat deleted permanently."})

# Subscriber WebSocket
@app.websocket("/ws/chat/{session_id}")
async def websocket_chat(websocket: WebSocket, session_id: str):
    await manager.connect_subscriber(session_id, websocket)
    try:
        while True:
            data_str = await websocket.receive_text()
            data = json.loads(data_str)
            action = data.get("action")

            if action == "init":
                name = data.get("name", "Subscriber")
                save_session(session_id, name)
                await manager.broadcast_to_admins({
                    "type": "new_session",
                    "session_id": session_id,
                    "name": name
                })

            elif action == "message":
                if is_user_blocked(session_id):
                    await manager.send_to_subscriber(session_id, {
                        "type": "message",
                        "session_id": session_id,
                        "sender": "admin",
                        "content": "⚠️ You have been muted by Admin.",
                        "timestamp": time.time()
                    })
                    continue

                name = data.get("name", "Subscriber")
                content = data.get("content", "").strip()
                if content:
                    ts = save_message(session_id, "user", content)
                    msg_obj = {
                        "type": "message",
                        "session_id": session_id,
                        "name": name,
                        "sender": "user",
                        "content": content,
                        "timestamp": ts
                    }
                    await manager.send_to_subscriber(session_id, msg_obj)
                    await manager.broadcast_to_admins(msg_obj)

                    if auto_bot_enabled and not content.startswith(("[IMAGE:", "[VOICE:")):
                        bot_reply = get_auto_bot_response(content)
                        if bot_reply:
                            await asyncio.sleep(1.0)
                            bot_ts = save_message(session_id, "admin", bot_reply)
                            bot_msg_obj = {
                                "type": "message",
                                "session_id": session_id,
                                "sender": "admin",
                                "content": bot_reply,
                                "timestamp": bot_ts
                            }
                            await manager.send_to_subscriber(session_id, bot_msg_obj)
                            await manager.broadcast_to_admins(bot_msg_obj)

    except WebSocketDisconnect:
        manager.disconnect_subscriber(session_id, websocket)
    except Exception:
        manager.disconnect_subscriber(session_id, websocket)

# Admin WebSocket
@app.websocket("/ws/admin")
async def websocket_admin(websocket: WebSocket):
    await manager.connect_admin(websocket)
    try:
        while True:
            data_str = await websocket.receive_text()
            data = json.loads(data_str)
            action = data.get("action")

            if action == "reply":
                session_id = data.get("session_id")
                content = data.get("content", "").strip()
                if session_id and content:
                    ts = save_message(session_id, "admin", content)
                    msg_obj = {
                        "type": "message",
                        "session_id": session_id,
                        "sender": "admin",
                        "content": content,
                        "timestamp": ts
                    }
                    await manager.send_to_subscriber(session_id, msg_obj)
                    await manager.broadcast_to_admins(msg_obj)

            elif action == "broadcast_all":
                content = data.get("content", "").strip()
                if content:
                    conn = sqlite3.connect(DB_FILE)
                    cursor = conn.cursor()
                    cursor.execute("SELECT session_id FROM sessions WHERE is_blocked = 0")
                    all_sessions = [row[0] for row in cursor.fetchall()]
                    conn.close()

                    now = time.time()
                    for sid in all_sessions:
                        save_message(sid, "admin", f"📢 [ANNOUNCEMENT] {content}")

                    broadcast_obj = {
                        "type": "broadcast",
                        "sender": "admin",
                        "content": f"📢 [ANNOUNCEMENT] {content}",
                        "timestamp": now
                    }
                    await manager.broadcast_to_all_subscribers(broadcast_obj)
                    await manager.broadcast_to_admins(broadcast_obj)

    except WebSocketDisconnect:
        manager.disconnect_admin(websocket)
    except Exception:
        manager.disconnect_admin(websocket)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)
