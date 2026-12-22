from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import requests
import os
import json
import threading
import asyncio

app = Flask(__name__, static_folder='.', static_url_path='')
CORS(app, resources={r"/api/*": {"origins": "*"}})

try:
    from bs4 import BeautifulSoup
except ImportError:
    BeautifulSoup = None

import re
import feedparser

# --- Memory Configuration ---
MEMORY_FILE = 'memory.json'
memory_lock = threading.Lock()

def load_memory():
    if os.path.exists(MEMORY_FILE):
        try:
            with open(MEMORY_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            print(f"Error loading memory: {e}")
            return {}
    return {}

def save_memory(data):
    with memory_lock:
        try:
            with open(MEMORY_FILE, 'w', encoding='utf-8') as f:
                json.dump(data, f, indent=2, ensure_ascii=False)
        except Exception as e:
            print(f"Error saving memory: {e}")

# Load all sessions into memory at startup
all_sessions = load_memory()

# --- Scraper Helpers ---
def clean_html(html_content):
    """Fallback: Convert raw HTML to somewhat readable text using regex if BS4 is missing."""
    # Remove script and style elements
    clean = re.sub(r'<(script|style|nav|footer)[^>]*>.*?</\1>', '', html_content, flags=re.DOTALL | re.IGNORECASE)
    # Remove tags
    clean = re.sub(r'<[^>]+>', ' ', clean)
    # Normalize whitespace
    clean = re.sub(r'\s+', ' ', clean).strip()
    return clean

# Web Scraper Helper (Lightweight BeautifulSoup)
def get_web_content(url):
    """Fetches and cleans web content using BeautifulSoup."""
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36'
    }
    
    # Try with SSL verification first, then fallback without it
    response = None
    for verify_ssl in [True, False]:
        try:
            if not verify_ssl:
                import urllib3
                urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)
            response = requests.get(url, timeout=15, headers=headers, verify=verify_ssl)
            response.raise_for_status()
            break  # Success
        except requests.exceptions.SSLError:
            if verify_ssl:
                print(f"SSL verification failed for {url}, retrying without verification...")
                continue  # Try again without SSL verify
            else:
                print(f"SSL Error even without verification for {url}")
                return None, None
        except Exception as e:
            print(f"Scraper Error: {e}")
            return None, None
    
    if not response:
        return None, None
    
    try:
        if BeautifulSoup:
            soup = BeautifulSoup(response.text, 'html.parser')
            
            # Remove junk elements
            for element in soup(['script', 'style', 'nav', 'footer', 'iframe', 'header', 'aside']):
                element.decompose()
            
            # Extract text
            text = soup.get_text(separator='\n')
            
            # Professional cleaning: normalize whitespace and remove empty lines
            lines = [line.strip() for line in text.splitlines() if line.strip()]
            clean_text = '\n'.join(lines)
            
            return clean_text, "Web Read"
        else:
            return clean_html(response.text), "Basic Read"
            
    except Exception as e:
        print(f"Parse Error: {e}")
        return None, None


def get_latest_news(query="latest news"):
    """Fetches top 5 headlines from Google News RSS."""
    try:
        url = f"https://news.google.com/rss/search?q={query.replace(' ', '+')}&hl=en-US&gl=US&ceid=US:en"
        feed = feedparser.parse(url)
        news_items = []
        for entry in feed.entries[:5]:
            news_items.append(f"- {entry.title} ({entry.link})")
        
        if not news_items:
            return "No recent news found for this topic."
        return "\n".join(news_items)
    except Exception as e:
        print(f"News Fetch Error: {e}")
        return "Sorry, I couldn't fetch the news right now."

@app.route('/api/health')
def health_check():
    return jsonify({"status": "ok", "message": "Backend is connected persistent!"})

# --- Gemini Configuration ---
API_KEY = "AIzaSyCRDdmtKoyCdTiPqi3zSXuTNmjcZ2Qyc4E"
GEMINI_API_URL = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={API_KEY}"

@app.route('/')
def index():
    """Serves the main frontend page."""
    return send_from_directory(app.static_folder, 'index.html')

# The default static route handles other files (CSS, JS, images)
# but we can add an explicit route for clarity if needed.
# However, Flask's default static server is efficient enough.

@app.route('/api/news', methods=['GET'])
def news_api():
    query = request.args.get('q', 'current top stories')
    news = get_latest_news(query)
    return jsonify({"news": news})

@app.route('/api/crawl', methods=['POST'])
def crawl_web():
    data = request.get_json()
    url = data.get('url')
    if not url:
        return jsonify({"error": "No URL provided"}), 400
        
    if not url.startswith(('http://', 'https://')):
        url = 'https://' + url

    try:
        content, provider = get_web_content(url)
        if content:
            return jsonify({"markdown": content, "provider": provider})
        return jsonify({"error": "Could not extract content from the provided URL."}), 500
    except Exception as e:
        print(f"Crawl API Error: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/history', methods=['GET'])
def get_history():
    session_id = request.args.get('sessionId')
    if not session_id:
        return jsonify({"error": "No sessionId provided"}), 400
    
    history = all_sessions.get(session_id, [])
    return jsonify({"history": history})

from datetime import datetime

@app.route('/api/chat', methods=['POST'])
def chat():
    # ... previous code ...
    data = request.get_json()
    prompt = data.get('prompt')
    lang_exchange = data.get('langExchange', False)
    file_data = data.get('file')
    web_context = data.get('webContext') # The Markdown from crawl
    session_id = data.get('sessionId', 'default') # Support sessions
    
    current_time = datetime.now().strftime("%A, %B %d, %Y")
    base_system_instruction = f"Current date: {current_time}. You are Manasa, a helpful and premium AI assistant."

    if not prompt and not file_data and not web_context:
        return jsonify({"error": "No prompt, file, or web context provided"}), 400
    
    # Prepend web context to prompt if available
    final_prompt = prompt
    
    # Automatic News Detection
    news_keywords = ["news", "update", "latest", "headlines", "happened today", "current events"]
    if prompt and any(keyword in prompt.lower() for keyword in news_keywords):
        print("News intent detected. Fetching latest updates...")
        news_context = get_latest_news(prompt)
        final_prompt = f"### TODAY'S LIVE NEWS CONTEXT ###\n{news_context}\n\n### USER REQUEST ###\n{prompt}"
    
    if web_context:
        final_prompt = f"### EXTERNAL WEB CONTEXT ###\n{web_context}\n\n{final_prompt}"

    # Get or create history for this session
    if session_id not in all_sessions:
        all_sessions[session_id] = []
    
    chat_history = all_sessions[session_id]
    
    try:
        # Build message parts for user
        parts = []
        if file_data:
            parts.append({
                "inlineData": {
                    "mimeType": file_data["mimeType"],
                    "data": file_data["data"]
                }
            })
        if prompt:
            parts.append({"text": final_prompt})

        # Add user message to history
        chat_history.append({"role": "user", "parts": [{"text": final_prompt}]})
        
        # Generate response using REST API
        payload = {"contents": chat_history}
        
        # Build final system instruction
        combined_instruction = base_system_instruction
        if lang_exchange:
            combined_instruction += " Also, you are acting as an expert language exchange partner. Carefully correct any grammar mistakes the user makes, and converse naturally in their target language to help them practice."
            
        payload["systemInstruction"] = {
            "parts": [{"text": combined_instruction}]
        }
            
        # --- New Retry Logic for High Demand Errors ---
        max_attempts = 3
        attempt = 0
        response = None
        
        while attempt < max_attempts:
            try:
                headers = {"Content-Type": "application/json"}
                response = requests.post(GEMINI_API_URL, json=payload, headers=headers)
                
                # If we get a 503 (Service Unavailable) or 429 (Too Many Requests), retry
                if response.status_code in [503, 429]:
                    attempt += 1
                    if attempt < max_attempts:
                        print(f"High demand on Gemini 2.5. Attempt {attempt}/{max_attempts}. Retrying in 2s...")
                        asyncio.run(asyncio.sleep(2)) # Small delay
                        continue
                break # Success or non-retryable error
            except Exception as e:
                print(f"Request error: {e}")
                attempt += 1
                if attempt >= max_attempts:
                    raise e
                asyncio.run(asyncio.sleep(2))

        if not response or response.status_code != 200:
            chat_history.pop()
            try:
                error_msg = response.json().get("error", {}).get("message", response.text)
            except:
                error_msg = response.text if response else "Connection failed"
            print(f"API Error ({response.status_code if response else '???'}):", error_msg)
            return jsonify({"error": error_msg}), response.status_code if response else 500
            
        data = response.json()
        
        # Extract the response text safely
        try:
            candidates = data.get("candidates", [])
            if not candidates:
                chat_history.pop()
                return jsonify({"error": "No response candidates returned."}), 500
                
            candidate = candidates[0]
            
            # Handle empty content (e.g., safety blocking)
            if "content" not in candidate:
                chat_history.pop()
                finish_reason = candidate.get("finishReason", "Unknown")
                return jsonify({"error": f"Response blocked by API. Reason: {finish_reason}"}), 500
                
            ai_text = candidate["content"]["parts"][0]["text"]
        except Exception as e:
            chat_history.pop()
            print("Parse API Error:", str(e), data)
            return jsonify({"error": "Unexpected API response format."}), 500
        
        # Add AI response to history
        chat_history.append({"role": "model", "parts": [{"text": ai_text}]})
        
        # Persist the change to disk
        save_memory(all_sessions)
        
        return jsonify({"response": ai_text})
            
    except Exception as e:
        if len(chat_history) > 0 and chat_history[-1]["role"] == "user":
            chat_history.pop()
        print(f"Server Error: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/clear', methods=['POST'])
def clear_chat():
    """Clear the conversation history for a specific session."""
    data = request.get_json()
    session_id = data.get('sessionId', 'default')
    
    if session_id in all_sessions:
        all_sessions[session_id] = []
        save_memory(all_sessions)
        
    return jsonify({"status": "Chat history cleared", "sessionId": session_id})

if __name__ == '__main__':
    print("Server starting on http://localhost:5000")
    app.run(debug=True, port=5000)
