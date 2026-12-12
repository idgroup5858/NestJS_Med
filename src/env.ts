/**
 * BIRINCHI import (`main.ts`, `seed.cli.ts`): `.env` yuklanadi va vaqt zonasi o'rnatiladi — "bugun", oy chegaralari,
 * qayta ko'rik muddati va hamshira vazifalari klinika vaqtida (server qaysi zonada turishidan qat'i nazar).
 */
import { config } from 'dotenv';

config({ quiet: true });
process.env.TZ ||= 'Asia/Tashkent';
