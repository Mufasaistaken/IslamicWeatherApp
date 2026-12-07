# Blissful Skies Weather App

Playful weather dashboard tailored for Arlington, VA with Quranic ayahs, GPT-generated weather snapshots, and looping recitations. Built for easy deployment on a local Ubuntu webserver.

## Getting Started

1. Copy `.env.example` to `.env` and populate:
   - `OPENAI_API_KEY`
   - Optionally tweak `OPENAI_MODEL` and `DEFAULT_LOCATION`.
2. Install dependencies:

```bash
npm install
```

3. Run the server:

```bash
npm run dev
```

4. Visit `http://localhost:3000` (or the domain proxied through Apache/Nginx).

## Notes on Weather & Ayahs

- Weather insights are produced by OpenAI and cached per location for an hour; the server refreshes Arlington automatically.
- Ayahs refresh every two hours and include a recitation URL (Al-Afasy) that loops in the UI. Audio autoplay may require a manual tap on some browsers.
- Treat both outputs as AI-assisted estimates/reminders. Adjust prompts in `src/server.js` if you need stricter formatting.

## Deployment & Security

- The server exposes `/api/weather` and `/api/ayah`, serving the React-free frontend from `public/`.
- Copy `.env.example` to `.env`; never commit real API keys. If a key has ever been committed or shared, rotate it immediately.
- Run behind TLS in production and set `NODE_ENV=production` so HSTS is enabled.
- The backend binds to `127.0.0.1` by default and should be exposed through Apache/Nginx via `http://127.0.0.1:3000/`.
- Location input, AI JSON payloads, caches, static files, headers, and API error responses are hardened by the server.
- Run `npm test` and `npm run check` before deployment.

## Customization Ideas

- Replace the buddy SVGs in `public/assets` with your own characters.
- Extend the backend with persistent storage if you need audit/history of ayahs or weather.
- Layer in background animations or Lottie assets for extra delight on tablets and phones.
