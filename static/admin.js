// Admin Mobile & Desktop Inbox Controller - Pro Media Edition

let activeSessionId = null;
let activeSessionName = '';
let ws = null;
let soundEnabled = true;
let audioCtx = null;
let autoBotEnabled = true;

let adminMediaRecorder = null;
let adminAudioChunks = [];
let adminRecTimerInterval = null;
let adminRecSeconds = 0;

const appContainer = document.querySelector('.admin-app-container');
const sessionsListContainer = document.getElementById('sessions-list');
const unreadTotalBadge = document.getElementById('unread-total-badge');
const activeUserName = document.getElementById('active-user-name');
const activeUserId = document.getElementById('active-user-id');
const adminMessagesBody = document.getElementById('admin-messages-body');
const adminReplyInput = document.getElementById('admin-reply-input');
const btnAdminSend = document.getElementById('btn-admin-send');
const btnBackMobile = document.getElementById('btn-back-to-inbox');
const btnSoundToggle = document.getElementById('btn-sound-toggle');
const btnToggleAutoBot = document.getElementById('btn-toggle-autobot');
const btnDeleteChat = document.getElementById('btn-delete-chat');
const btnBlockUser = document.getElementById('btn-block-user');
const btnExportLog = document.getElementById('btn-export-log');

const adminFileInput = document.getElementById('admin-file-input');
const btnAdminAttachImage = document.getElementById('btn-admin-attach-image');
const btnAdminRecordVoice = document.getElementById('btn-admin-record-voice');
const adminRecordingBar = document.getElementById('admin-recording-bar');
const adminRecTimer = document.getElementById('admin-rec-timer');
const btnAdminStopRec = document.getElementById('btn-admin-stop-rec');
const btnAdminCancelRec = document.getElementById('btn-admin-cancel-rec');

const broadcastModal = document.getElementById('broadcast-modal');
const btnOpenBroadcast = document.getElementById('btn-open-broadcast');
const btnCloseBroadcast = document.getElementById('btn-close-broadcast');
const btnSendBroadcast = document.getElementById('btn-send-broadcast');
const broadcastTextInput = document.getElementById('broadcast-text-input');

function playNotificationChime() {
    if (!soundEnabled) return;
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();

        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.setValueAtTime(880, now + 0.1);

        gain.gain.setValueAtTime(0.15, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.3);

        osc.connect(gain);
        gain.connect(audioCtx.destination);

        osc.start(now);
        osc.stop(now + 0.3);
    } catch (e) {
        console.warn('Audio chime error:', e);
    }
}

btnSoundToggle.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    btnSoundToggle.textContent = `🔊 SOUND: ${soundEnabled ? 'ON' : 'OFF'}`;
});

btnToggleAutoBot.addEventListener('click', async () => {
    try {
        const resp = await fetch('/api/admin/toggle-bot', { method: 'POST' });
        const data = await resp.json();
        autoBotEnabled = data.auto_bot_enabled;
        btnToggleAutoBot.textContent = `🤖 AUTO-BOT: ${autoBotEnabled ? 'ON' : 'OFF'}`;
        btnToggleAutoBot.className = autoBotEnabled ? 'btn-bot-active' : 'btn-secondary-sm';
    } catch (e) {
        console.error('Failed to toggle bot:', e);
    }
});

btnBackMobile.addEventListener('click', () => {
    appContainer.classList.remove('show-chat');
});

function connectAdminWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/admin`;

    ws = new WebSocket(wsUrl);

    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'message' || data.type === 'broadcast') {
            if (data.sender === 'user') {
                playNotificationChime();
            }
            if (activeSessionId === data.session_id) {
                appendAdminMessage(data);
            }
            loadSessions();
        } else if (data.type === 'new_session') {
            playNotificationChime();
            loadSessions();
        } else if (data.type === 'session_deleted') {
            if (activeSessionId === data.session_id) {
                activeSessionId = null;
                adminMessagesBody.innerHTML = '<div class="admin-empty-notice"><div class="notice-icon">💬</div><p>Chat deleted by admin.</p></div>';
                btnDeleteChat.style.display = 'none';
                btnBlockUser.style.display = 'none';
                btnExportLog.style.display = 'none';
                adminReplyInput.disabled = true;
                btnAdminSend.disabled = true;
                btnAdminAttachImage.disabled = true;
                btnAdminRecordVoice.disabled = true;
            }
            loadSessions();
        }
    };

    ws.onclose = () => {
        setTimeout(connectAdminWebSocket, 3000);
    };
}

async function loadSessions() {
    try {
        const resp = await fetch('/api/admin/sessions');
        const sessions = await resp.json();
        renderSessionsList(sessions);
    } catch (err) {
        console.error('Failed to load sessions:', err);
    }
}

function renderSessionsList(sessions) {
    sessionsListContainer.innerHTML = '';
    let totalUnread = 0;

    if (sessions.length === 0) {
        sessionsListContainer.innerHTML = '<div class="empty-state">No subscriber chats yet.</div>';
        unreadTotalBadge.textContent = '0 UNREAD';
        return;
    }

    sessions.forEach(s => {
        totalUnread += s.unread_admin;
        const card = document.createElement('div');
        card.className = `session-card ${s.session_id === activeSessionId ? 'active' : ''}`;
        
        let lastMsgDisplay = s.last_message || 'Chat started';
        if (lastMsgDisplay.startsWith('[IMAGE:')) lastMsgDisplay = '📷 Sent an Image';
        if (lastMsgDisplay.startsWith('[VOICE:')) lastMsgDisplay = '🎤 Sent a Voice Note';

        card.innerHTML = `
            <div class="session-card-top">
                <span class="session-name">👤 ${escapeHtml(s.name)} ${s.is_blocked ? '<span style="color:var(--accent-rose);">(Blocked)</span>' : ''}</span>
                ${s.unread_admin > 0 ? `<span class="session-unread">${s.unread_admin}</span>` : ''}
            </div>
            <div class="session-last-msg">${escapeHtml(lastMsgDisplay)}</div>
        `;

        card.addEventListener('click', () => {
            selectSession(s);
        });

        sessionsListContainer.appendChild(card);
    });

    unreadTotalBadge.textContent = `${totalUnread} UNREAD`;
}

async function selectSession(session) {
    activeSessionId = session.session_id;
    activeSessionName = session.name;

    activeUserName.textContent = session.name;
    activeUserId.textContent = `ID: ${session.session_id}`;
    
    btnDeleteChat.style.display = 'inline-block';
    btnBlockUser.style.display = 'inline-block';
    btnExportLog.style.display = 'inline-block';
    
    adminReplyInput.disabled = false;
    btnAdminSend.disabled = false;
    btnAdminAttachImage.disabled = false;
    btnAdminRecordVoice.disabled = false;

    appContainer.classList.add('show-chat');
    loadSessions();

    try {
        const resp = await fetch(`/api/admin/messages/${session.session_id}`);
        const messages = await resp.json();
        renderMessageHistory(messages);
    } catch (err) {
        console.error('Failed to load messages:', err);
    }
}

function renderMessageHistory(messages) {
    adminMessagesBody.innerHTML = '';
    messages.forEach(msg => appendAdminMessage(msg));
}

function appendAdminMessage(msg) {
    const row = document.createElement('div');
    const isUser = msg.sender === 'user';
    row.className = `msg-row ${isUser ? 'user' : 'admin'}`;

    const date = new Date(msg.timestamp * 1000);
    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    let bodyHtml = '';
    const content = msg.content || '';

    if (content.startsWith('[IMAGE:') && content.endsWith(']')) {
        const imgUrl = content.substring(7, content.length - 1);
        bodyHtml = `<img src="${escapeHtml(imgUrl)}" class="chat-img-thumb" onclick="window.open('${escapeHtml(imgUrl)}', '_blank')">`;
    } else if (content.startsWith('[VOICE:') && content.endsWith(']')) {
        const audioUrl = content.substring(7, content.length - 1);
        bodyHtml = `<audio controls src="${escapeHtml(audioUrl)}" class="chat-audio-player"></audio>`;
    } else {
        bodyHtml = escapeHtml(content);
    }

    row.innerHTML = `
        <div class="msg-bubble">${bodyHtml}</div>
        <span class="msg-time">${timeStr}</span>
    `;

    adminMessagesBody.appendChild(row);
    adminMessagesBody.scrollTop = adminMessagesBody.scrollHeight;
}

btnBlockUser.addEventListener('click', async () => {
    if (!activeSessionId) return;
    if (confirm(`Block ${activeSessionName} from sending messages?`)) {
        try {
            await fetch(`/api/admin/block/${activeSessionId}`, { method: 'POST' });
            alert(`User ${activeSessionName} blocked.`);
            loadSessions();
        } catch (e) {
            alert('Failed to block user');
        }
    }
});

btnExportLog.addEventListener('click', async () => {
    if (!activeSessionId) return;
    try {
        const resp = await fetch(`/api/admin/messages/${activeSessionId}`);
        const messages = await resp.json();
        
        let transcript = `=== CHAT TRANSCRIPT WITH ${activeSessionName} (${activeSessionId}) ===\n\n`;
        messages.forEach(m => {
            const time = new Date(m.timestamp * 1000).toLocaleString();
            transcript += `[${time}] ${m.sender.toUpperCase()}: ${m.content}\n`;
        });

        const blob = new Blob([transcript], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `chat-transcript-${activeSessionName.replace(/\s+/g, '_')}.txt`;
        a.click();
        URL.revokeObjectURL(url);
    } catch (e) {
        alert('Failed to export log');
    }
});

btnDeleteChat.addEventListener('click', async () => {
    if (!activeSessionId) return;
    if (confirm(`Are you sure you want to permanently delete the chat with ${activeSessionName}?`)) {
        try {
            await fetch(`/api/admin/chat/${activeSessionId}`, { method: 'DELETE' });
            activeSessionId = null;
            btnDeleteChat.style.display = 'none';
            btnBlockUser.style.display = 'none';
            btnExportLog.style.display = 'none';
            adminReplyInput.disabled = true;
            btnAdminSend.disabled = true;
            btnAdminAttachImage.disabled = true;
            btnAdminRecordVoice.disabled = true;
            adminMessagesBody.innerHTML = '<div class="admin-empty-notice"><div class="notice-icon">💬</div><p>Chat deleted by admin.</p></div>';
            loadSessions();
        } catch (e) {
            alert('Failed to delete chat');
        }
    }
});

btnOpenBroadcast.addEventListener('click', () => {
    broadcastModal.classList.add('show');
});

btnCloseBroadcast.addEventListener('click', () => {
    broadcastModal.classList.remove('show');
});

btnSendBroadcast.addEventListener('click', () => {
    const content = broadcastTextInput.value.trim();
    if (content && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            action: 'broadcast_all',
            content: content
        }));
        broadcastTextInput.value = '';
        broadcastModal.classList.remove('show');
        alert('📢 Announcement broadcasted to ALL subscribers successfully!');
    }
});

function sendAdminReply(text) {
    const content = text || adminReplyInput.value.trim();
    if (content && activeSessionId && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            action: 'reply',
            session_id: activeSessionId,
            content: content
        }));
        adminReplyInput.value = '';
    }
}

// Admin Image Upload
btnAdminAttachImage.addEventListener('click', () => {
    if (activeSessionId) adminFileInput.click();
});

adminFileInput.addEventListener('change', async () => {
    if (adminFileInput.files && adminFileInput.files[0]) {
        const file = adminFileInput.files[0];
        const formData = new FormData();
        formData.append('file', file);

        try {
            const resp = await fetch('/api/upload-media', {
                method: 'POST',
                body: formData
            });
            const data = await resp.json();
            if (data.url && activeSessionId) {
                sendAdminReply(`[IMAGE:${data.url}]`);
            }
        } catch (e) {
            alert('Failed to upload image');
        }
        adminFileInput.value = '';
    }
});

// Admin Voice Note Recorder
btnAdminRecordVoice.addEventListener('click', async () => {
    if (!activeSessionId) return;
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        adminMediaRecorder = new MediaRecorder(stream);
        adminAudioChunks = [];

        adminMediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) adminAudioChunks.push(event.data);
        };

        adminMediaRecorder.onstop = async () => {
            clearInterval(adminRecTimerInterval);
            adminRecordingBar.style.display = 'none';

            const audioBlob = new Blob(adminAudioChunks, { type: 'audio/webm' });
            if (audioBlob.size < 100) return;

            const formData = new FormData();
            formData.append('file', audioBlob, 'admin_voice.webm');

            try {
                const resp = await fetch('/api/upload-media', {
                    method: 'POST',
                    body: formData
                });
                const data = await resp.json();
                if (data.url && activeSessionId) {
                    sendAdminReply(`[VOICE:${data.url}]`);
                }
            } catch (e) {
                alert('Failed to upload voice note');
            }
        };

        adminMediaRecorder.start();
        adminRecordingBar.style.display = 'flex';
        adminRecSeconds = 0;
        adminRecTimer.textContent = '00:00';

        adminRecTimerInterval = setInterval(() => {
            adminRecSeconds++;
            const mins = String(Math.floor(adminRecSeconds / 60)).padStart(2, '0');
            const secs = String(adminRecSeconds % 60).padStart(2, '0');
            adminRecTimer.textContent = `${mins}:${secs}`;
        }, 1000);

    } catch (err) {
        alert('Microphone access denied or not supported');
    }
});

btnAdminStopRec.addEventListener('click', () => {
    if (adminMediaRecorder && adminMediaRecorder.state === 'recording') {
        adminMediaRecorder.stop();
    }
});

btnAdminCancelRec.addEventListener('click', () => {
    if (adminMediaRecorder && adminMediaRecorder.state === 'recording') {
        adminAudioChunks = [];
        adminMediaRecorder.stop();
    }
});

btnAdminSend.addEventListener('click', () => sendAdminReply());
adminReplyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendAdminReply();
});

document.querySelectorAll('.quick-chip').forEach(chip => {
    chip.addEventListener('click', () => {
        const text = chip.getAttribute('data-text');
        if (activeSessionId) {
            sendAdminReply(text);
        } else {
            alert('Please select a subscriber chat from the inbox first!');
        }
    });
});

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

window.addEventListener('DOMContentLoaded', () => {
    loadSessions();
    connectAdminWebSocket();
});
