import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/aviso";
import { FlechaAtras } from "@/components/marca";
import { rutaSegura } from "@/lib/redir";
import { requerirProfesional } from "@/lib/sesion";
import { plantillaDesdeFila } from "@/lib/plantillas";
import { activarPlantilla } from "../acciones";
import { EditorPlantilla } from "./editor-plantilla";

export const metadata = { title: "Editar plantilla" };

export default async function EditarPlantilla({ params, searchParams }: PageProps<"/panel/plantillas/[id]">) {
  const { id: plantillaId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(plantillaId)) notFound();
  const { supabase } = await requerirProfesional();
  // La RLS solo devuelve plantillas propias: la de otra profesional da 404.
  const { data } = await supabase
    .from("plantillas_ficha")
    .select("id, nombre, descripcion, campos_ficha, campos_atencion, ocultos, retirados, activa")
    .eq("id", plantillaId)
    .maybeSingle();
  if (!data) notFound();
  const p = plantillaDesdeFila(data);
  // Solo se vuelve a una ficha del panel (se revisa después de normalizar la ruta).
  const ruta = typeof sp.volver === "string" ? rutaSegura(sp.volver, "") : "";
  const volver = /^\/panel\/pacientes\/[0-9a-f-]{36}$/i.test(ruta) ? ruta : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel/plantillas" className="enlace inline-flex items-center gap-1 text-[15px]"><FlechaAtras className="size-4" />Plantillas de ficha</Link>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="titulo">{p.nombre}</h1>
            <p className="mt-1 max-w-[62ch] text-[15px] text-slate-600">
              Agrega, quita, renombra u ordena los campos. Si quitas uno, lo que ya escribiste en él sigue guardado en cada ficha.
            </p>
          </div>
          {data.activa ? (
            <span className="rounded-full bg-menta px-3 py-1 text-sm font-semibold text-acento-oscuro">En uso en tus fichas</span>
          ) : (
            <form action={activarPlantilla}>
              <input type="hidden" name="id" value={data.id} />
              <button className="btn-sec">Usar en mis fichas</button>
            </form>
          )}
        </div>
      </div>
      <Aviso error={sp.error} ok={sp.ok} />
      <EditorPlantilla
        id={data.id}
        activa={data.activa}
        volver={volver}
        inicial={{ nombre: p.nombre, descripcion: p.descripcion, ficha: p.ficha, atencion: p.atencion, ocultos: p.ocultos }}
      />
    </div>
  );
}
