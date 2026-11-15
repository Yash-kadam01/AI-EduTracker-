import os
from dotenv import load_dotenv
from google import genai

load_dotenv()
key = os.getenv("GEMINI_API_KEY")
print("Key found:", bool(key), "| starts with:", key[:3] if key else None)

client = genai.Client(api_key=key)
try:
    names = [m.name.replace("models/", "") for m in client.models.list() if "flash" in m.name]
    print("Flash models you can use:", names)
except Exception as e:
    print("LIST FAILED:", repr(e)[:300])

for name in ["gemini-3.5-flash", "gemini-2.5-flash"]:
    try:
        r = client.models.generate_content(model=name, contents="Say OK")
        print(name, "WORKS:", r.text.strip()[:20])
    except Exception as e:
        print(name, "FAILED:", repr(e)[:300])