import os
from pathlib import Path
from dotenv import load_dotenv
from app import create_app

load_dotenv(Path(__file__).resolve().parent / ".env")
app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("FLASK_PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=os.environ.get("FLASK_ENV") == "development")
