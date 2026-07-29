# 📈 Trading Support Web Live Chat & Mobile Admin Desk (Ultra Media Edition)

[![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=FastAPI&logoColor=white)](https://fastapi.tiangolo.com/)
[![WebSockets](https://img.shields.io/badge/WebSockets-010101?style=for-the-badge&logo=socket.io&logoColor=white)](https://websockets.readthedocs.io/)
[![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=SQLite&logoColor=white)](https://www.sqlite.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)

A privacy-first, full-stack real-time live chat desk designed specifically for **WhatsApp & Telegram Trading Channels**. It allows subscribers to communicate with the Admin, send payment deposit screenshots, and record voice notes **WITHOUT revealing the Admin's personal phone number or private contact info**.

---

## 🔥 Key Features

### 📱 1. Subscriber Chat UI
- 🔒 **100% End-to-End Privacy**: Keeps Admin phone number completely private.
- 📷 **Image & Screenshot Upload**: 1-Click upload for payment receipts, deposit screenshots, and trading charts with image lightbox preview.
- 🎤 **Voice Note Audio Recording**: Microphone button powered by browser `MediaRecorder` API with live timer (`🔴 Recording 00:05...`) and native audio playback.
- ⚡ **Optimistic UI Dispatch**: Messages render instantly on screen with `@keyframes slideUpFade` animation.
- 🔔 **Audio & Tab Pulse Notifications**: Web Audio API synthesized chime sound + browser tab title pulsing `(1) NEW ADMIN MESSAGE!`.
- 💎 **FAQ Quick Tap Chips**: Instant action buttons for VIP Signal Fees, Broker Registration Links, and Payment Options.

### ⚡ 2. Admin Mobile & Desktop Control Desk
- 📢 **Mass Broadcast Engine**: Write announcements and blast them to **ALL subscribers' chat boxes simultaneously**.
- 🤖 **AI Auto-Reply Bot Assistant**: Toggleable bot (`🤖 AUTO-BOT: ON`) that answers VIP pricing & broker questions automatically with 1.0s delay.
- 📷 & 🎤 **Admin Media Replies**: Admin can reply using text, images/screenshots (`📷`), and recorded voice notes (`🎤`).
- 🚫 **Spammer Blocking**: 1-Click user block/mute functionality.
- 📥 **Chat Transcript Export**: Download complete chat history as clean `.txt` files.
- 🗑️ **Permanent Chat Deletion**: 1-Click SQLite session purging.

---

## 🛠️ Tech Stack & Architecture

- **Backend**: Python 3.12, FastAPI, Uvicorn, SQLite3, `python-multipart`.
- **Real-Time Layer**: Asynchronous WebSockets (`/ws/chat/{session_id}` and `/ws/admin`).
- **Frontend**: HTML5, Vanilla JavaScript (ES6+), Glassmorphism CSS3 (`backdrop-filter: blur(16px)`).
- **Design Tokens**: Dark Obsidian (`#060911`), Emerald Neon (`#10b981`), Gold (`#f59e0b`).

---

## 🚀 Quick Start & Installation

```bash
# 1. Clone the repository
git clone https://github.com/your-username/trading-support-chat.git
cd trading-support-chat

# 2. Install dependencies
pip install -r requirements.txt

# 3. Launch the server
python server.py
```

- **Subscriber View**: `http://127.0.0.1:8000/`
- **Admin Mobile Desk**: `http://127.0.0.1:8000/admin`

---

## 📄 License
Licensed under the [MIT License](LICENSE).
