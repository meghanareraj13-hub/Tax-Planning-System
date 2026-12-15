import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env", override=True)
print("Gemini key loaded:", bool(os.environ.get("GEMINI_API_KEY", "").strip()))

from app import create_app

app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("FLASK_PORT", 5000))
    app.run(
        host="0.0.0.0",
        port=port,
        debug=True
    )