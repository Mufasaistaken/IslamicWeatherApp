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
- The ayah is selected to encourage steadfastness in deen and remembrance of Allah. It refreshes automatically every 24 hours and includes a looping Al-Afasy recitation.
- The landscape layout places the ayah and weather side by side. In a TV browser, use the remote arrows to move the focus outline and OK or Enter to activate a button. On remotes with a pointer, point and click. Recitation starts only when you select Play.
- Weather values are estimates without a live weather feed. Check ayah text and translations against a verified Quran edition.

## Deployment Tips

- The server exposes `/api/weather` and `/api/ayah`, serving the React-free frontend from `public/`.
- Keep your `.env` secret and load it via systemd/PM2 for production.
- If Apache is handling TLS, proxy to `http://127.0.0.1:3000/` and set `NODE_ENV=production`. Leave forwarded IP headers untrusted unless the local proxy overwrites `X-Forwarded-For` with the actual client address. For that setup, set `TRUST_PROXY=loopback`.
- The endpoints are public. Each process limits requests to 60 per client per minute. It allows up to eight new OpenAI calls per client per minute, 20 overall per minute, and four concurrently. Apply shared rate limits at the proxy if running multiple processes. For a private dashboard, require authentication at the proxy.
- Run `npm test`, `npm run check`, and `npm audit` before deployment.

## Customization Ideas

- Replace the buddy SVGs in `public/assets` with your own characters.
- Extend the backend with persistent storage if you need audit/history of ayahs or weather.
- Layer in background animations or Lottie assets for extra delight on tablets and phones.
