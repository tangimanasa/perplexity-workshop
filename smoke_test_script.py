import requests
import json
import sys
import io
import time

# Fix Windows encoding
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

BASE_URL = "http://localhost:5000"
results = []

def test_endpoint(name, method, endpoint, data=None):
    print(f"\n--- Testing: {name} ---")
    try:
        if method == "GET":
            resp = requests.get(f"{BASE_URL}{endpoint}", timeout=30)
        else:
            resp = requests.post(f"{BASE_URL}{endpoint}", json=data, timeout=60)
        
        if resp.status_code == 200:
            print(f"  [PASS] {name} - Status 200")
            results.append(("PASS", name))
            return resp.json()
        elif resp.status_code == 429:
            print(f"  [WARN] {name} - Quota limit hit (429). This is expected on free tier.")
            results.append(("WARN", name))
            return None
        else:
            print(f"  [FAIL] {name} - Status {resp.status_code}")
            try:
                print(f"  Detail: {resp.json()}")
            except:
                print(f"  Detail: {resp.text[:200]}")
            results.append(("FAIL", name))
            return None
    except requests.exceptions.ConnectionError:
        print(f"  [FAIL] {name} - Could not connect to server!")
        results.append(("FAIL", name))
        return None
    except Exception as e:
        print(f"  [FAIL] {name} - Error: {e}")
        results.append(("FAIL", name))
        return None

def run_smoke_test():
    print("=" * 60)
    print("  MANASA GEMINI CLONE - SMOKE TEST SUITE")
    print("=" * 60)
    
    # ---- TEST 1: Health Check ----
    health = test_endpoint("Health Check", "GET", "/api/health")
    if health:
        print(f"  Server says: {health.get('message', 'N/A')}")
    
    # ---- TEST 2: News Retrieval ----
    news = test_endpoint("News Engine (RSS)", "GET", "/api/news?q=technology+news")
    if news and 'news' in news:
        lines = news['news'].split('\n')
        print(f"  Headlines found: {len(lines)}")
        for line in lines[:3]:
            print(f"    > {line[:80]}")
    
    # ---- TEST 3: Web Crawl (BeautifulSoup) ----
    crawl = test_endpoint("Web Crawl (BeautifulSoup)", "POST", "/api/crawl", {"url": "https://example.com"})
    if crawl and 'markdown' in crawl:
        print(f"  Provider: {crawl.get('provider', 'unknown')}")
        print(f"  Content length: {len(crawl['markdown'])} chars")
        print(f"  Preview: {crawl['markdown'][:100]}...")
    
    # ---- TEST 4: Basic Chat ----
    chat = test_endpoint("Basic Chat (Date Awareness)", "POST", "/api/chat", {
        "prompt": "What is today's date? Keep it short.",
        "sessionId": "smoke_test_session_v2"
    })
    if chat and 'response' in chat:
        print(f"  AI says: {chat['response'][:120]}")
    
    # Small delay to avoid quota
    time.sleep(2)
    
    # ---- TEST 5: Language Exchange Mode ----
    lang = test_endpoint("Language Exchange Mode", "POST", "/api/chat", {
        "prompt": "I is going to the market yesterday. Please correct me.",
        "langExchange": True,
        "sessionId": "smoke_test_lang_v2"
    })
    if lang and 'response' in lang:
        print(f"  AI correction: {lang['response'][:120]}")
    
    # ---- TEST 6: Session History ----
    history = test_endpoint("Session History", "GET", "/api/history?sessionId=smoke_test_session_v2")
    if history and 'history' in history:
        print(f"  Messages in session: {len(history['history'])}")

    # ---- SUMMARY ----
    print("\n" + "=" * 60)
    print("  SMOKE TEST RESULTS SUMMARY")
    print("=" * 60)
    passes = sum(1 for r in results if r[0] == "PASS")
    warns = sum(1 for r in results if r[0] == "WARN")
    fails = sum(1 for r in results if r[0] == "FAIL")
    
    for status, name in results:
        icon = "[PASS]" if status == "PASS" else "[WARN]" if status == "WARN" else "[FAIL]"
        print(f"  {icon} {name}")
    
    print(f"\n  Total: {passes} passed, {warns} warnings, {fails} failed out of {len(results)} tests")
    print("=" * 60)

if __name__ == "__main__":
    run_smoke_test()
