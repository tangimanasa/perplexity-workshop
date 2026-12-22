const searchInput = document.querySelector('.search-input');
const responseContainer = document.getElementById('response-container');
const responseText = document.getElementById('ai-response-text');
const greetingSection = document.querySelector('.greeting-section');
const actionButtons = document.querySelector('.action-buttons');
const chatMessages = document.getElementById('chat-messages');

// --- Markdown Rendering ---
function renderMarkdown(text) {
    let html = text;
    // Code blocks (```lang\n...\n```)
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code class="language-$1">$2</code></pre>');
    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');
    // Bold
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // Italic
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
    // Headers
    html = html.replace(/^### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^## (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^# (.+)$/gm, '<h2>$1</h2>');
    // Unordered lists
    html = html.replace(/^\* (.+)$/gm, '<li>$1</li>');
    html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>');
    // Ordered lists
    html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');
    // Line breaks → paragraphs
    html = html.replace(/\n\n/g, '</p><p>');
    html = html.replace(/\n/g, '<br>');
    html = '<p>' + html + '</p>';
    // Clean up empty paragraphs
    html = html.replace(/<p>\s*<\/p>/g, '');
    return html;
}

// --- Typewriter Effect ---
function typewriterEffect(element, text, speed = 8) {
    const rendered = renderMarkdown(text);
    element.innerHTML = '';
    element.style.opacity = '1';
    
    // For HTML content, insert in chunks
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = rendered;
    const fullText = tempDiv.innerHTML;
    
    let i = 0;
    let inTag = false;
    let buffer = '';
    
    function type() {
        if (i < fullText.length) {
            const char = fullText[i];
            if (char === '<') inTag = true;
            if (inTag) {
                buffer += char;
                if (char === '>') {
                    inTag = false;
                    element.innerHTML += buffer;
                    buffer = '';
                }
            } else {
                element.innerHTML += char;
            }
            i++;
            // Scroll the response container into view
            element.scrollTop = element.scrollHeight;
            requestAnimationFrame(() => setTimeout(type, inTag ? 0 : speed));
        }
    }
    type();
}

// --- Send Message ---
async function sendMessage(prompt) {
    if (!prompt || prompt.trim() === '') return;
    
    // Hide greeting and action buttons
    greetingSection.style.display = 'none';
    actionButtons.style.display = 'none';
    responseContainer.style.display = 'block';
    
    // Show user message in chat
    const userBubble = document.createElement('div');
    userBubble.className = 'chat-bubble user-bubble';
    
    let attachmentHtml = '';
    if (window.currentFile) {
        if (window.currentFile.mimeType.startsWith('image/')) {
            attachmentHtml = `<img src="data:${window.currentFile.mimeType};base64,${window.currentFile.data}" style="max-height: 150px; border-radius: 8px; margin-bottom: 8px; display: block;">`;
        } else {
            attachmentHtml = `<div style="font-size: 0.8rem; background: rgba(255,255,255,0.1); padding: 5px 10px; border-radius: 4px; margin-bottom: 8px; display: inline-block;">📎 Attached File</div>`;
        }
    }
    
    userBubble.innerHTML = `
        <div class="bubble-label"><span class="material-icons-outlined" style="font-size:16px;">person</span> You</div>
        <div class="bubble-content">${attachmentHtml}${escapeHtml(prompt)}</div>
    `;
    chatMessages.appendChild(userBubble);
    
    // Show loading bubble for AI
    const aiBubble = document.createElement('div');
    aiBubble.className = 'chat-bubble ai-bubble';
    aiBubble.innerHTML = `
        <div class="bubble-label"><span class="sparkle-icon" style="font-size:14px;">✨</span> Gemini 2.5 Flash</div>
        <div class="bubble-content"><div class="loading"></div></div>
    `;
    chatMessages.appendChild(aiBubble);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    
    try {
        const payload = { 
            prompt: prompt,
            langExchange: document.getElementById('lang-exchange-checkbox')?.checked || false,
            sessionId: getSessionId()
        };
        
        // Add attached file if any
        if (window.currentFile) {
            payload.file = window.currentFile;
            if (typeof clearFile === 'function') clearFile();
        }

        // Add web context if any
        if (window.currentWebContext) {
            payload.webContext = window.currentWebContext;
            window.currentWebContext = null;
            // Remove the badge if it exists
            const badge = document.getElementById('web-context-badge');
            if (badge) badge.remove();
        }

        const result = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await result.json();
        const contentEl = aiBubble.querySelector('.bubble-content');
        
        if (result.status === 429) {
            // Quota handling
            let seconds = 30; // Default wait
            contentEl.innerHTML = `<span class="error-text">⚠️ Gemini is taking a short break (Free Tier limit). I'll be ready again in <span id="quota-timer">${seconds}</span> seconds.</span>`;
            
            const timerInterval = setInterval(() => {
                seconds--;
                const timerSpan = document.getElementById('quota-timer');
                if (timerSpan) timerSpan.innerText = seconds;
                if (seconds <= 0) {
                    clearInterval(timerInterval);
                    contentEl.innerHTML = `<span class="error-text">✨ Ready! You can try sending your message again now.</span>`;
                }
            }, 1000);
            return;
        }

        if (data.response) {
            typewriterEffect(contentEl, data.response);
        } else if (data.error) {
            contentEl.innerHTML = `<span class="error-text">⚠️ ${escapeHtml(data.error)}</span>`;
        }
    } catch (error) {
        console.error('Fetch error:', error);
        const contentEl = aiBubble.querySelector('.bubble-content');
        contentEl.innerHTML = `<span class="error-text">⚠️ Connection error. Please ensure the backend is running in the terminal.</span>`;
    }
    
    searchInput.value = '';
    searchInput.focus();
}

function getSessionId() {
    let sid = localStorage.getItem('manasa_session_id');
    if (!sid) {
        sid = 'session-' + Math.random().toString(36).substring(2, 15);
        localStorage.setItem('manasa_session_id', sid);
    }
    return sid;
}

async function loadHistoryFromServer() {
    const sid = getSessionId();
    try {
        const res = await fetch(`/api/history?sessionId=${sid}`);
        const data = await res.json();
        if (data.history && data.history.length > 0) {
            // Hide greetings if we have history
            greetingSection.style.display = 'none';
            actionButtons.style.display = 'none';
            responseContainer.style.display = 'block';
            
            data.history.forEach(msg => {
                appendMessageBubble(msg.role, msg.parts);
            });
        }
    } catch (e) {
        console.error("Failed to load history:", e);
    }
}

function appendMessageBubble(role, parts) {
    const isUser = role === 'user';
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${isUser ? 'user-bubble' : 'ai-bubble'}`;
    
    let text = '';
    let attachmentHtml = '';
    
    parts.forEach(p => {
        if (p.text) text += p.text;
        if (p.inlineData) {
            attachmentHtml = `<div style="font-size: 0.8rem; background: rgba(255,255,255,0.1); padding: 5px 10px; border-radius: 4px; margin-bottom: 8px; display: inline-block;">📎 Attached File</div>`;
        }
    });

    const label = isUser ? 
        '<span class="material-icons-outlined" style="font-size:16px;">person</span> You' : 
        '<span class="sparkle-icon" style="font-size:14px;">✨</span> Gemini 2.5 Flash';

    bubble.innerHTML = `
        <div class="bubble-label">${label}</div>
        <div class="bubble-content">${attachmentHtml}${isUser ? escapeHtml(text) : renderMarkdown(text)}</div>
    `;
    
    chatMessages.appendChild(bubble);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Initial session history load
loadHistoryFromServer();

async function checkConnection() {
    const statusEl = document.getElementById('conn-status');
    const dot = statusEl?.querySelector('.status-dot');
    const text = statusEl?.querySelector('.status-text');
    
    try {
        const res = await fetch('/api/health');
        if (res.ok) {
            statusEl?.classList.remove('offline');
            statusEl?.classList.add('online');
            if (text) text.textContent = "Online";
            console.log("Connected to backend successfully!");
        } else {
            throw new Error();
        }
    } catch (e) {
        statusEl?.classList.remove('online');
        statusEl?.classList.add('offline');
        if (text) text.textContent = "Offline";
        console.error("No backend connection detected. Local API call failed:", e);
    }
}

// Check server connection periodically
checkConnection();
setInterval(checkConnection, 5000);

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// --- Input Events ---
searchInput.addEventListener('focus', function() {
    document.querySelector('.input-container').classList.add('focused');
});

searchInput.addEventListener('blur', function() {
    document.querySelector('.input-container').classList.remove('focused');
});

searchInput.addEventListener('keypress', function(e) {
    if (e.key === 'Enter' && searchInput.value.trim() !== '') {
        sendMessage(searchInput.value.trim());
    }
});

// --- Pill Button Actions ---
document.querySelectorAll('.pill-button').forEach(btn => {
    btn.addEventListener('click', function() {
        const text = this.textContent.trim();
        searchInput.value = text;
        sendMessage(text);
    });
});

// --- New Chat Button ---
const newChatBtn = document.getElementById('new-chat-btn');
if (newChatBtn) {
    newChatBtn.addEventListener('click', async function() {
        // Clear server-side history
        try { 
            await fetch('/api/clear', { 
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId: getSessionId() })
            }); 
        } catch(e) {}
        // Reset UI
        chatMessages.innerHTML = '';
        responseContainer.style.display = 'none';
        greetingSection.style.display = 'flex';
        actionButtons.style.display = 'flex';
        searchInput.value = '';
        searchInput.focus();
    });
}
// --- File Handling & Speech API ---
window.currentFile = null;
const fileUpload = document.getElementById('file-upload');
const filePreviewContainer = document.getElementById('file-preview-container');
const filePreviewImg = document.getElementById('file-preview-img');
const removeFileBtn = document.getElementById('remove-file-btn');
const micBtn = document.getElementById('mic-btn');

function clearFile() {
    window.currentFile = null;
    if (fileUpload) fileUpload.value = '';
    if (filePreviewContainer) filePreviewContainer.style.display = 'none';
    if (filePreviewImg) filePreviewImg.src = '';
}

if (fileUpload && filePreviewContainer) {
    fileUpload.addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (!file) return;
        
        const reader = new FileReader();
        reader.onload = function(event) {
            const base64Data = event.target.result.split(',')[1];
            window.currentFile = {
                mimeType: file.type,
                data: base64Data
            };
            
            filePreviewContainer.style.display = 'flex';
            if (file.type.startsWith('image/')) {
                filePreviewImg.src = event.target.result;
                filePreviewImg.style.display = 'block';
            } else {
                filePreviewImg.src = ''; 
                filePreviewImg.style.display = 'none';
                let fileNameSpan = document.getElementById('file-preview-name');
                if(!fileNameSpan) {
                    fileNameSpan = document.createElement('span');
                    fileNameSpan.id = 'file-preview-name';
                    fileNameSpan.className = 'file-name';
                    filePreviewContainer.insertBefore(fileNameSpan, removeFileBtn);
                }
                fileNameSpan.textContent = file.name;
            }
        };
        reader.readAsDataURL(file);
    });
    
    if (removeFileBtn) {
        removeFileBtn.addEventListener('click', clearFile);
    }
}

// --- Speech Recognition ---
if (micBtn) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        
        recognition.onstart = function() {
            micBtn.classList.add('active');
            searchInput.placeholder = "Listening...";
        };
        
        recognition.onresult = function(event) {
            const transcript = event.results[0][0].transcript;
            searchInput.value = transcript;
            // Optionally auto-send: sendMessage(transcript); searchInput.value='';
        };
        
        recognition.onspeechend = function() {
            recognition.stop();
        };
        
        recognition.onend = function() {
            micBtn.classList.remove('active');
            searchInput.placeholder = "Ask Gemini";
        };
        
        recognition.onerror = function(event) {
            console.error("Speech recognition error", event.error);
            micBtn.classList.remove('active');
            searchInput.placeholder = "Ask Gemini";
        };
        
        micBtn.addEventListener('click', function() {
            if (micBtn.classList.contains('active')) {
                recognition.stop();
            } else {
                try {
                    recognition.start();
                } catch(e) {}
            }
        });
    } else {
        micBtn.addEventListener('click', function() {
            alert("Speech Recognition API is not supported in this browser.");
        });
    }
}

// --- Web Crawling Logic ---
window.currentWebContext = null;
const webBtn = document.getElementById('web-btn');
const urlOverlay = document.getElementById('url-input-overlay');
const urlInput = document.getElementById('url-input');
const urlSubmitBtn = document.getElementById('url-submit-btn');
const urlCloseBtn = document.getElementById('url-close-btn');

const newsBtn = document.getElementById('news-btn');

if (newsBtn) {
    newsBtn.addEventListener('click', () => {
        searchInput.value = "What is the latest news today?";
        sendMessage();
    });
}

if (webBtn) {
    webBtn.addEventListener('click', () => {
        urlOverlay.style.display = urlOverlay.style.display === 'none' ? 'flex' : 'none';
        if (urlOverlay.style.display === 'flex') urlInput.focus();
    });
}

if (urlCloseBtn) {
    urlCloseBtn.addEventListener('click', () => {
        urlOverlay.style.display = 'none';
    });
}

if (urlSubmitBtn) {
    urlSubmitBtn.addEventListener('click', () => crawlUrl());
}

if (urlInput) {
    urlInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') crawlUrl();
    });
}

async function crawlUrl() {
    const url = urlInput.value.trim();
    if (!url) return;

    urlSubmitBtn.disabled = true;
    urlSubmitBtn.textContent = '...';
    
    try {
        const response = await fetch('/api/crawl', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: url })
        });
        
        const data = await response.json();
        
        if (data.markdown) {
            window.currentWebContext = data.markdown;
            urlOverlay.style.display = 'none';
            urlInput.value = '';
            
            // Show a badge in the input area
            showWebBadge(url, data.provider);
        } else {
            alert("Failed to crawl: " + (data.error || "Unknown error"));
        }
    } catch (error) {
        console.error("Crawl error:", error);
        alert("Connection error while crawling.");
    } finally {
        urlSubmitBtn.disabled = false;
        urlSubmitBtn.textContent = 'Go';
    }
}

function showWebBadge(url, provider = "Webpage") {
    // Basic domain extraction
    let domain = "Webpage";
    try {
        domain = new URL(url).hostname;
    } catch(e) {}
    
    // Remove existing badge if any
    const oldBadge = document.getElementById('web-context-badge');
    if (oldBadge) oldBadge.remove();

    const badge = document.createElement('div');
    badge.id = 'web-context-badge';
    badge.className = 'file-preview-item crawl-badge';
    badge.style.display = 'flex';
    badge.innerHTML = `
        <span class="material-icons-outlined" style="font-size:16px;">public</span>
        <span class="file-name">${domain} detached</span>
        <span class="material-icons-outlined remove-file" id="remove-web-btn" style="cursor:pointer; margin-left:8px;">close</span>
    `;
    
    const container = document.getElementById('file-preview-container');
    container.style.display = 'flex';
    container.appendChild(badge);
    
    document.getElementById('remove-web-btn').addEventListener('click', () => {
        window.currentWebContext = null;
        badge.remove();
        if (container.children.length === 0) container.style.display = 'none';
    });
}
