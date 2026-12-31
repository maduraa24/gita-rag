# Bhagavad-gita As It Is — Grounded Q&A

Grounded RAG assistant over the scanned 1972 edition of *Bhagavad-gita As It Is* by His Divine Grace A.C. Bhaktivedanta Swami Prabhupada, with a React + Framer Motion frontend served by FastAPI.

## Setup

1. Install Python dependencies in `.venv`:
   ```powershell
   .venv\Scripts\pip.exe install -r requirements.txt
   ```

2. Build the React frontend:
   ```powershell
   cd frontend
   npm install
   npm run build
   cd ..
   ```

3. Ensure `.env` contains `GEMINI_API_KEY` and `GEMINI_MODEL`.

## Run (Single Command)

```powershell
.venv\Scripts\python.exe server.py
```

Then open **http://localhost:8000** in your browser.

*(The previous Streamlit interface remains available in `app.py` as a backup.)*
