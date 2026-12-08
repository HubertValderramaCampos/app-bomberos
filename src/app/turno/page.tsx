"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { KeyRound, LoaderCircle, LogOut, RefreshCw, Shield, CarFront, Truck, Users } from "lucide-react";
import { Credito } from "@/components/Credito";

interface Persona {
  grado: string | null;
  apellidos: string;
  nombres: string;
  rentado: boolean;
  hora_ingreso: string | null;
  es_piloto: boolean;
  es_al_mando: boolean;
  funciones: string[];
}

interface Unidad {
  codigo: string;
  tipo: string;
  estado: string;
  motivo: string | null;
}

interface Turno {
  actualizado: string | null;
  estado_general: string | null;
  personal: Persona[];
  unidades: Unidad[];
}

const CLAVE_PIN = "turno-pin";
const REFRESCO_MS = 60_000;

// PIN guardado en el teléfono: se lee como store externo (evita setState dentro de un efecto)
const EVENTO_PIN = "turno-pin-cambio";
function suscribirPin(cb: () => void) {
  window.addEventListener(EVENTO_PIN, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENTO_PIN, cb);
    window.removeEventListener("storage", cb);
  };
}
function guardarPin(pin: string | null) {
  if (pin) localStorage.setItem(CLAVE_PIN, pin);
  else localStorage.removeItem(CLAVE_PIN);
  window.dispatchEvent(new Event(EVENTO_PIN));
}

function hace(iso: string | null, ahora: number): string {
  if (!iso) return "sin datos";
  const min = Math.round((ahora - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "hace instantes";
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h ${min % 60} min`;
}

const titulo = (s: string) => s.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase());

export default function TurnoPage() {
  // null mientras se hidrata (en el servidor no hay localStorage)
  const pin = useSyncExternalStore(suscribirPin, () => localStorage.getItem(CLAVE_PIN) ?? "", () => null);
  const [entrada, setEntrada] = useState("");
  const [turno, setTurno] = useState<Turno | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    document.title = "De turno · Alerta 116";
  }, []);

  const cargar = useCallback(async (p: string) => {
    setCargando(true);
    try {
      const r = await fetch("/api/turno", { headers: { "x-turno-pin": p }, cache: "no-store" });
      const d = await r.json();
      if (r.status === 401 || r.status === 429) {
        guardarPin(null);
        setTurno(null);
        setError(d.error);
        return;
      }
      if (!r.ok) {
        setError(d.error ?? "No se pudo cargar.");
        return;
      }
      if (localStorage.getItem(CLAVE_PIN) !== p) guardarPin(p);
      setTurno(d);
      setAhora(Date.now());
      setError(null);
    } catch {
      setError("Sin conexión con el servidor.");
    } finally {
      setCargando(false);
    }
  }, []);

  // Refresca cada minuto mientras la pantalla está abierta
  useEffect(() => {
    if (!pin) return;
    const primera = setTimeout(() => void cargar(pin), 0);
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void cargar(pin);
      setAhora(Date.now());
    }, REFRESCO_MS);
    return () => {
      clearTimeout(primera);
      clearInterval(t);
    };
  }, [pin, cargar]);

  const salir = () => {
    guardarPin(null);
    setTurno(null);
    setEntrada("");
  };

  if (pin === null) return null;

  if (!pin) {
    return (
      <div className="mx-auto max-w-sm space-y-4 pt-6">
        <h1 className="font-display text-xl font-bold uppercase tracking-wide">De turno</h1>
        <form
          className="space-y-3 rounded-2xl border border-line bg-surface p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (entrada.trim()) void cargar(entrada.trim());
          }}
        >
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-3 text-muted">
              <KeyRound className="size-5" />
            </span>
            <p className="text-sm text-muted">
              Quién está en la B-150 ahora mismo. Solo para pilotos: ingresa el PIN de la compañía.
            </p>
          </div>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={entrada}
            onChange={(e) => setEntrada(e.target.value)}
            placeholder="PIN"
            className="h-12 w-full rounded-xl border border-line-strong bg-surface-2 px-4 text-center font-mono text-lg tracking-[0.4em] outline-none focus:border-accent"
            aria-label="PIN de pilotos"
          />
          {error && <p className="text-sm text-accent-strong">{error}</p>}
          <button type="submit" disabled={!entrada.trim() || cargando} className="h-11 w-full rounded-xl bg-accent font-semibold text-white disabled:opacity-50">
            {cargando ? <LoaderCircle className="mx-auto size-4 animate-spin" /> : "Entrar"}
          </button>
        </form>
      </div>
    );
  }

  const personal = turno?.personal ?? [];
  // Al mando primero, luego pilotos, luego por hora de llegada
  const ordenados = [...personal].sort(
    (a, b) => Number(b.es_al_mando) - Number(a.es_al_mando) || Number(b.es_piloto) - Number(a.es_piloto),
  );
  const pilotos = personal.filter((p) => p.es_piloto).length;
  const viejo = turno?.actualizado ? ahora - new Date(turno.actualizado).getTime() > 20 * 60_000 : false;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="font-display text-xl font-bold uppercase tracking-wide">De turno · B-150</h1>
        <button onClick={() => void cargar(pin)} className="ml-auto grid size-9 place-items-center rounded-lg text-muted hover:bg-surface hover:text-text" aria-label="Actualizar">
          <RefreshCw className={`size-4 ${cargando ? "animate-spin" : ""}`} />
        </button>
        <button onClick={salir} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface hover:text-text" aria-label="Salir">
          <LogOut className="size-4" />
        </button>
      </div>

      {error && <p className="rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">{error}</p>}

      {!turno && !error && (
        <p className="flex items-center gap-2 text-muted">
          <LoaderCircle className="size-4 animate-spin" /> Cargando…
        </p>
      )}

      {turno && !turno.actualizado && (
        <p className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-muted">
          El scraper acaba de arrancar; la primera lectura llega en unos minutos.
        </p>
      )}

      {turno?.actualizado && (
        <>
          <section className="grid grid-cols-3 gap-2">
            <Dato icono={<Users className="size-4" />} valor={personal.length} etiqueta="en cuartel" />
            <Dato icono={<CarFront className="size-4" />} valor={pilotos} etiqueta={pilotos === 1 ? "piloto" : "pilotos"} />
            <Dato icono={<Shield className="size-4" />} valor={turno.estado_general ?? "—"} etiqueta="estado" pequeno />
          </section>

          <p className={`text-xs ${viejo ? "text-warn" : "text-dim"}`}>
            Intranet leída {hace(turno.actualizado, ahora)}
            {viejo && " — el dato puede estar desactualizado"}
          </p>

          <section className="overflow-hidden rounded-2xl border border-line bg-surface">
            {ordenados.length === 0 && <p className="p-4 text-sm text-muted">Nadie registrado en el cuartel.</p>}
            <ul className="divide-y divide-line">
              {ordenados.map((p, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-3">
                  <span
                    className={`grid size-10 shrink-0 place-items-center rounded-full ${p.es_piloto ? "bg-accent/15 text-accent-strong" : "bg-surface-3 text-muted"}`}
                  >
                    {p.es_piloto ? <CarFront className="size-5" /> : <Users className="size-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {!p.rentado && p.grado && <span className="text-muted">{p.grado} </span>}
                      {titulo(p.apellidos)}
                      {p.nombres && <span className="font-normal text-muted">, {titulo(p.nombres)}</span>}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {p.rentado && <Chip>Rentado</Chip>}
                      {p.funciones.map((f) => (
                        <Chip key={f} fuerte={f === "piloto" || f === "al mando"}>
                          {f}
                        </Chip>
                      ))}
                    </div>
                  </div>
                  {p.hora_ingreso && (
                    <span className="shrink-0 text-right font-mono text-xs text-dim">
                      llegó
                      <br />
                      {p.hora_ingreso}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {turno.unidades.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 font-display text-base font-bold uppercase tracking-wide text-muted">
                <Truck className="size-4" /> Unidades
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {turno.unidades.map((u) => {
                  const enBase = u.estado === "EN BASE" && !u.motivo;
                  return (
                    <div key={u.codigo} className="rounded-xl border border-line bg-surface px-3 py-2">
                      <p className="font-display font-bold uppercase tracking-wide">{u.codigo}</p>
                      <p className={`text-xs font-semibold ${enBase ? "text-ok" : "text-warn"}`}>{u.motivo ?? u.estado}</p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      <Credito />
    </div>
  );
}

function Dato({ icono, valor, etiqueta, pequeno }: { icono: React.ReactNode; valor: number | string; etiqueta: string; pequeno?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <span className="text-dim">{icono}</span>
      <p className={`mt-1 font-display font-bold uppercase leading-tight ${pequeno ? "text-sm" : "text-2xl"}`}>{valor}</p>
      <p className="text-xs text-muted">{etiqueta}</p>
    </div>
  );
}

function Chip({ children, fuerte }: { children: React.ReactNode; fuerte?: boolean }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${fuerte ? "bg-accent/15 text-accent-strong" : "bg-surface-3 text-muted"}`}>
      {children}
    </span>
  );
}
