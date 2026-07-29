// Subscriber Live Chat Script - Media Edition (Images & Voice Notes)

let sessionId = localStorage.getItem('trading_session_id');
if (!sessionId) {
    sessionId = 'sub_' + Math.random().toString(36).substring(2, 11);
    localStorage.setItem('trading_session_id', sessionId);
}

let userName = localStorage.getItem('trading_user_name') || '';
let ws = null;
let audioCtx = null;
let originalTitle = document.title;
let titleTimer = null;
let renderedMsgIds = new Set();

// MediaRecorder Variables
let mediaRecorder = null;
let audioChunks = [];
let recTimerInterval = null;
let recSeconds = 0;

const nameModal = document.getElementById('name-modal');
const userNameInput = document.getElementById('user-name-input');
const btnStartChat = document.getElementById('btn-start-chat');
const messageInput = document.getElementById('message-input');
const btnSend = document.getElementById('btn-send');
const messagesList = document.getElementById('messages-list');
const chatBody = document.getElementById('chat-body');
const typingIndicator = document.getElementById('typing-indicator');

// File Upload & Voice Elements
const fileInput = document.getElementById('file-input');
const btnAttachImage = document.getElementById('btn-attach-image');
const btnRecordVoice = document.getElementById('btn-record-voice');
const recordingBar = document.getElementById('recording-bar');
const recTimer = document.getElementById('rec-timer');
const btnStopRec = document.getElementById('btn-stop-rec');
const btnCancelRec = document.getElementById('btn-cancel-rec');

function playUserChime() {
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();

        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.exponentialRampToValueAtTime(1046.50, now + 0.15);

        gain.gain.setValueAtTime(0.15, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.25);

        osc.connect(gain);
        gain.connect(audioCtx.destination);

        osc.start(now);
        osc.stop(now + 0.25);
    } catch (e) {
        console.warn('User Audio Chime error:', e);
    }
}

function triggerTitlePulse() {
    if (titleTimer) clearInterval(titleTimer);
    let state = false;
    titleTimer = setInterval(() => {
        document.title = state ? "🔔 (1) NEW ADMIN MESSAGE!" : originalTitle;
        state = !state;
    }, 1000);
}

window.addEventListener('focus', () => {
    if (titleTimer) {
        clearInterval(titleTimer);
        document.title = originalTitle;
    }
});

if (userName) {
    userNameInput.value = userName;
    initChat();
}

btnStartChat.addEventListener('click', () => {
    const val = userNameInput.value.trim();
    if (val) {
        userName = val;
        localStorage.setItem('trading_user_name', userName);
        initChat();
    }
});

userNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') btnStartChat.click();
});

function initChat() {
    nameModal.style.display = 'none';
    messageInput.disabled = false;
    btnSend.disabled = false;

    connectWebSocket();
}

function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/chat/${sessionId}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        ws.send(JSON.stringify({
            action: 'init',
            name: userName
        }));
    };

    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'message' || data.type === 'broadcast') {
            const msgKey = `${data.sender}_${data.timestamp}_${data.content}`;
            if (renderedMsgIds.has(msgKey)) return;
            
            renderedMsgIds.add(msgKey);
            if (data.sender === 'admin') {
                playUserChime();
                triggerTitlePulse();
                if (typingIndicator) typingIndicator.style.display = 'none';
            }
            appendMessage(data);
        }
    };

    ws.onclose = () => {
        setTimeout(connectWebSocket, 2000);
    };
}

function appendMessage(msg) {
    const row = document.createElement('div');
    const isUser = msg.sender === 'user';
    row.className = `msg-row ${isUser ? 'user' : 'admin'}`;

    const date = new Date((msg.timestamp || Date.now() / 1000) * 1000);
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

    messagesList.appendChild(row);
    chatBody.scrollTop = chatBody.scrollHeight;
}

function sendMessage(text) {
    const content = text || messageInput.value.trim();
    if (!content) return;

    const nowSec = Date.now() / 1000;
    const msgKey = `user_${nowSec}_${content}`;
    renderedMsgIds.add(msgKey);

    appendMessage({
        sender: 'user',
        content: content,
        timestamp: nowSec
    });

    messageInput.value = '';

    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            action: 'message',
            name: userName,
            content: content
        }));
    } else {
        connectWebSocket();
        setTimeout(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ action: 'message', name: userName, content: content }));
            }
        }, 1000);
    }
}

btnSend.addEventListener('click', () => sendMessage());
messageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendMessage();
});

// Image Upload Handler
btnAttachImage.addEventListener('click', () => {
    fileInput.click();
});

fileInput.addEventListener('change', async () => {
    if (fileInput.files && fileInput.files[0]) {
        const file = fileInput.files[0];
        const formData = new FormData();
        formData.append('file', file);

        try {
            const resp = await fetch('/api/upload-media', {
                method: 'POST',
                body: formData
            });
            const data = await resp.json();
            if (data.url) {
                sendMessage(`[IMAGE:${data.url}]`);
            }
        } catch (e) {
            alert('Failed to upload image');
        }
        fileInput.value = '';
    }
});

// Voice Note Recording Handler
btnRecordVoice.addEventListener('click', async () => {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];

        mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) audioChunks.push(event.data);
        };

        mediaRecorder.onstop = async () => {
            clearInterval(recTimerInterval);
            recordingBar.style.display = 'none';

            const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
            if (audioBlob.size < 100) return;

            const formData = new FormData();
            formData.append('file', audioBlob, 'voice_note.webm');

            try {
                const resp = await fetch('/api/upload-media', {
                    method: 'POST',
                    body: formData
                });
                const data = await resp.json();
                if (data.url) {
                    sendMessage(`[VOICE:${data.url}]`);
                }
            } catch (e) {
                alert('Failed to upload voice note');
            }
        };

        mediaRecorder.start();
        recordingBar.style.display = 'flex';
        recSeconds = 0;
        recTimer.textContent = '00:00';

        recTimerInterval = setInterval(() => {
            recSeconds++;
            const mins = String(Math.floor(recSeconds / 60)).padStart(2, '0');
            const secs = String(recSeconds % 60).padStart(2, '0');
            recTimer.textContent = `${mins}:${secs}`;
        }, 1000);

    } catch (err) {
        alert('Microphone access denied or not supported');
    }
});

btnStopRec.addEventListener('click', () => {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
    }
});

btnCancelRec.addEventListener('click', () => {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        audioChunks = [];
        mediaRecorder.stop();
    }
});

// FAQ Quick Tap Chips
document.querySelectorAll('.faq-chip').forEach(chip => {
    chip.addEventListener('click', () => {
        const text = chip.getAttribute('data-faq');
        sendMessage(text);
    });
});

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
