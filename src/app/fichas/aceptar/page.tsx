import Link from "next/link";
import { redirect } from "next/navigation";
import { Aviso } from "@/components/aviso";
import { Escudo } from "@/components/marca";
import { esToken } from "@/lib/accesos";
import { obtenerSesion } from "@/lib/sesion";
import { aceptarAutorizacion } from "../acciones";

export const metadata = { title: "Aceptar permiso para ver una ficha" };

/** El enlace del correo trae el token. Aceptar es un POST: abrir el enlace no cambia nada. */
export default async function Aceptar({ searchParams }: PageProps<"/fichas/aceptar">) {
  const sp = await searchParams;
  const t = typeof sp.t === "string" && esToken(sp.t) ? sp.t : null;
  const sesion = await obtenerSesion();
  if (t && !sesion) redirect(`/ingresar?siguiente=${encodeURIComponent(`/fichas/aceptar?t=${t}`)}`);
  return (
    <div className="contenedor py-8 sm:py-12">
      <div className="mx-auto max-w-[34rem] space-y-4">
        <h1 className="titulo flex items-center gap-2"><Escudo className="size-7 text-marca-700" />Ver una ficha clínica</h1>
        <Aviso error={sp.error} />
        {t ? (
          <form action={aceptarAutorizacion} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <input type="hidden" name="t" value={t} />
            <p className="text-[15px]">Una paciente te autorizó a ver su ficha clínica. Estás con la cuenta <b>{sesion?.perfil.email}</b>: debe ser el correo al que llegó la invitación.</p>
            <p className="text-[15px] text-slate-600">Es información reservada (Ley 20.584). Úsala solo para el fin con que te la compartieron. Cada apertura queda registrada y la paciente puede quitarte el permiso cuando quiera.</p>
            <button className="btn">Aceptar y ver la ficha</button>
          </form>
        ) : (
          <p className="text-[15px] text-slate-600">El enlace no es válido. <Link className="enlace" href="/fichas">Ir a Mi ficha clínica</Link></p>
        )}
      </div>
    </div>
  );
}
