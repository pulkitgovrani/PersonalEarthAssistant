import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** Always load `server/.env` regardless of `process.cwd()` (root `npm run dev` uses repo root cwd). */
const serverDir = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.join(serverDir, '../.env') })
