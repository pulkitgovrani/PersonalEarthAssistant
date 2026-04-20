# Personal Earth Assistant

Vite + React SPA with an Express API: **Auth0** login (JWT + audience), **Gemini** on the server only, **SQLite** profile + chat history keyed by Auth0 `sub`. Built for the [DEV Weekend Challenge: Earth Day Edition](https://dev.to/challenges/weekend-2026-04-16).

## Quick start (local)

1. **Auth0**

   - Create a **Single Page Application** client.
   - Create an **API** with an identifier (e.g. `https://personal-earth-api`) — this value is your **audience**.
   - Under the API, authorize the SPA client if required by your tenant defaults.
   - Application URLs (dev): Callback, Logout, and Allowed Web Origins → `http://localhost:5173`.

2. **Google AI Studio**

   - Create an API key for the Gemini API (server-side only).

3. **Env files**

   - Copy [client/.env.example](client/.env.example) → `client/.env` (Auth0 SPA vars).
   - Copy [server/.env.example](server/.env.example) → `server/.env` (Auth0 API validation, `GOOGLE_API_KEY` or Groq via `LLM_PROVIDER`, `CLIENT_ORIGIN`, etc.).

4. **Run**

   ```bash
   npm install
   npm run dev
   ```

   - UI: [http://localhost:5173](http://localhost:5173)
   - API: [http://localhost:3001](http://localhost:3001) (proxied as `/api` from Vite)

## Production build (single Node process)

```bash
npm run build
npm start
```

Serves the Vite build from `server/public` and the API on the same port (default **3000**). Set `CLIENT_ORIGIN` to your public URL (comma-separated for multiple).

## Auth0 for Agents note

This MVP demonstrates **human identity** (SPA JWT), **server-side secrets** (Gemini key never in the browser), and **tool execution** (Gemini `update_user_habits` → SQLite) scoped by `sub`. For a submission, add your Auth0 for Agents–specific flow (e.g. agent credentials / MCP) per Auth0 docs and describe it in your DEV post.

## License

MIT
