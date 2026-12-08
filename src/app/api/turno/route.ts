import { timingSafeEqual } from "node:crypto";
import { ipDe } from "@/lib/server/ratelimit";

export const dynamic = "force-dynamic";

/**
 * Quién está de turno en la compañía (B-150), según el scraper (lee la intranet cada 5 min
 * con SU sesión y lo publica solo a esta PC). Son nombres reales y dicen cuándo el cuartel
 * está vacío: la app es pública, así que se exige el PIN de pilotos (TURNO_PIN).
 */
const URL_TURNO = process.env.TURNO_URL || "http://host.docker.internal:8085/turno";

// Intentos fallidos por IP. Bloquea ANTES de mirar el PIN: si no, quien prueba PINs
// al azar igual entraría al acertar en medio del bloqueo.
const MAX_FALLOS = 10;
const VENTANA_MS = 15 * 60_000;
const g = globalThis as unknown as { __turnoFallos?: Map<string, number[]> };
const nuevoMapa = () => new Map<string, number[]>();
const fallos = (g.__turnoFallos ??= nuevoMapa());

function fallosRecientes(ip: string): number[] {
  const ahora = Date.now();
  const lista = (fallos.get(ip) ?? []).filter((t) => ahora - t < VENTANA_MS);
  if (lista.length) fallos.set(ip, lista);
  else fallos.delete(ip);
  return lista;
}

function pinValido(dado: string | null): boolean {
  const pin = process.env.TURNO_PIN;
  if (!pin || !dado) return false;
  const a = Buffer.from(dado);
  const b = Buffer.from(pin);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  const sinCache = { "Cache-Control": "no-store" };
  if (!process.env.TURNO_PIN) {
    return Response.json({ error: "La vista de turno aún no está habilitada (falta TURNO_PIN)." }, { status: 503, headers: sinCache });
  }
  const ip = ipDe(req);
  const previos = fallosRecientes(ip);
  if (previos.length >= MAX_FALLOS) {
    return Response.json({ error: "Demasiados intentos. Espera 15 minutos." }, { status: 429, headers: sinCache });
  }
  if (!pinValido(req.headers.get("x-turno-pin"))) {
    fallos.set(ip, [...previos, Date.now()]);
    if (fallos.size > 5000) fallos.delete(fallos.keys().next().value!);
    return Response.json({ error: "PIN incorrecto." }, { status: 401, headers: sinCache });
  }
  try {
    const r = await fetch(URL_TURNO, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return Response.json(await r.json(), { headers: sinCache });
  } catch (e) {
    return Response.json({ error: `El scraper no responde: ${(e as Error).message}` }, { status: 502, headers: sinCache });
  }
}
