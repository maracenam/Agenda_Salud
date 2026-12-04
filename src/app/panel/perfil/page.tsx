import Link from "next/link";
import { Aviso } from "@/components/aviso";
import { Ubicacion } from "@/components/marca";
import { requerirProfesional } from "@/lib/sesion";
import { cargarEspecialidades } from "@/lib/consultas";
import { moduloDe } from "@/lib/especialidades";
import { regimenDe } from "@/lib/consulta-ingresos";
import { REGIMENES } from "@/lib/ingresos";
import { guardarPerfil } from "../acciones";
import { Formulario } from "@/components/formulario";

export const metadata = { title: "Mi perfil profesional" };

export default async function PerfilPro({ searchParams }: PageProps<"/panel/perfil">) {
  const sp = await searchParams;
  const { id, supabase, perfil } = await requerirProfesional();
  const [{ data: pro }, especialidades, trib] = await Promise.all([
    supabase.from("profesionales").select("*").eq("id", id).single(),
    cargarEspecialidades(),
    regimenDe(supabase, id),
  ]);
  const esp = especialidades.find((e) => e.id === pro?.especialidad_id);
  const modulo = moduloDe(esp?.slug);
  const iniciales = perfil.nombre.split(" ").filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo">Mi perfil profesional</h1>
        <p className="mt-1 max-w-[62ch] text-[15px] text-slate-600">
          Es lo que ven tus pacientes antes de reservar. Tu nombre se cambia en{" "}
          <Link className="enlace" href="/cuenta">Mis datos</Link>.
        </p>
      </div>
      <Aviso error={sp.error} ok={sp.ok} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Formulario action={guardarPerfil} className="rounded-xl border border-slate-200 bg-white">
          <div className="space-y-6 p-5 sm:p-6">
            <fieldset>
              <legend className="mb-3 font-bold text-marca-800">Cómo te presentas</legend>
              <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="etiqueta" htmlFor="especialidad_id">Especialidad</label>
                <select className="campo" id="especialidad_id" name="especialidad_id" defaultValue={pro?.especialidad_id ?? ""} aria-describedby="esp-ayuda">
                  {especialidades.map((e) => (
                    <option key={e.id} value={e.id}>{e.nombre}</option>
                  ))}
                </select>
                <p id="esp-ayuda" className="mt-1.5 text-sm text-slate-600">
                  Define en qué sección del buscador apareces y los campos de tu ficha clínica. Si la cambias, los datos de fichas anteriores se conservan.
                </p>
              </div>
              <div>
                <label className="etiqueta" htmlFor="titulo">Título</label>
                <input className="campo" id="titulo" name="titulo" defaultValue={pro?.titulo ?? ""} placeholder={modulo.ejemplos.titulo} />
              </div>
              <div>
                <label className="etiqueta" htmlFor="registro_sis">Registro en la Superintendencia de Salud</label>
                <input className="campo" id="registro_sis" name="registro_sis" defaultValue={pro?.registro_sis ?? ""} />
              </div>
              <div className="sm:col-span-2">
                <label className="etiqueta" htmlFor="bio">Presentación</label>
                <textarea
                  className="campo"
                  id="bio"
                  name="bio"
                  rows={5}
                  defaultValue={pro?.bio ?? ""}
                  placeholder={modulo.ejemplos.bio}
                />
              </div>
              </div>
            </fieldset>
            <fieldset className="border-t border-slate-200 pt-5">
              <legend className="float-left mb-3 w-full font-bold text-marca-800">Dónde atiendes</legend>
              <div className="clear-both grid gap-4 sm:grid-cols-[2fr_1fr]">
              <div className="rounded-lg bg-slate-50 px-4 py-3 text-[15px] sm:col-span-2">
                <p className="text-slate-700">
                  {pro?.direccion || pro?.comuna ? [pro?.direccion, pro?.comuna].filter(Boolean).join(", ") : "Aún no indicas la dirección."}
                </p>
                <Link href="/panel/horarios" className="enlace text-[15px]">Editar tus lugares de atención</Link>
                <span className="text-sm text-slate-600"> · Si atiendes en más de un lugar, agrégalos ahí con sus horarios.</span>
              </div>
              <div>
                <label className="etiqueta" htmlFor="telefono_consulta">Teléfono de la consulta <span className="font-normal text-slate-500">(opcional)</span></label>
                <input className="campo" id="telefono_consulta" name="telefono_consulta" type="tel" maxLength={30} defaultValue={pro?.telefono_consulta ?? ""} placeholder="+56 2 2345 6789" aria-describedby="tel-ayuda" />
                <p id="tel-ayuda" className="mt-1.5 text-sm text-slate-600">Lo ven tus pacientes cuando ya no pueden cambiar la hora por la web.</p>
              </div>
              </div>
            </fieldset>
            <fieldset className="border-t border-slate-200 pt-5">
              <legend className="float-left mb-3 w-full font-bold text-marca-800">Reglas de reserva</legend>
              <div className="clear-both max-w-sm">
                <label className="etiqueta" htmlFor="horas_min_cambio">Horas mínimas de aviso para cancelar o cambiar</label>
                <input className="campo w-32" id="horas_min_cambio" name="horas_min_cambio" type="number" min={0} max={72} defaultValue={pro?.horas_min_cambio ?? 2} />
              </div>
              <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg border border-slate-300 p-4 has-checked:border-acento has-checked:bg-acento-claro">
                <input type="checkbox" name="publicado" defaultChecked={pro?.publicado} className="mt-0.5 size-5 accent-acento" />
                <span>
                  <span className="block font-semibold">Publicar mi página</span>
                  <span className="text-[15px] text-slate-600">Aparecerás en el buscador y se podrá reservar contigo.</span>
                </span>
              </label>
            </fieldset>
            <fieldset className="border-t border-slate-200 pt-5">
              <legend className="float-left mb-1 w-full font-bold text-marca-800">Bonos que recibes</legend>
              <p className="clear-both mb-3 text-[15px] text-slate-600">Si tienes convenio, al marcar una cita como atendida te proponemos el bono según la previsión de la paciente.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-300 p-3.5 has-checked:border-acento has-checked:bg-acento-claro">
                  <input type="checkbox" name="recibe_bono_fonasa" defaultChecked={pro?.recibe_bono_fonasa} className="size-5 accent-acento" />
                  <span className="font-semibold">Bono Fonasa</span>
                </label>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-300 p-3.5 has-checked:border-acento has-checked:bg-acento-claro">
                  <input type="checkbox" name="recibe_bono_isapre" defaultChecked={pro?.recibe_bono_isapre} className="size-5 accent-acento" />
                  <span className="font-semibold">Bono Isapre</span>
                </label>
              </div>
            </fieldset>
            <fieldset className="border-t border-slate-200 pt-5" id="regimen">
              <legend className="float-left mb-1 w-full font-bold text-marca-800">Cómo boleteas</legend>
              <p className="clear-both mb-3 max-w-[62ch] text-[15px] text-slate-600">
                Con esto calculamos en Mis ingresos cuánto es impuesto y cuánto te queda. Si no sabes cuál es el tuyo, pregúntale a tu contador.
              </p>
              <div className="grid gap-2">
                {REGIMENES.map((r) => (
                  <label key={r.valor} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-300 p-3.5 has-checked:border-acento has-checked:bg-acento-claro">
                    <input type="radio" name="regimen" value={r.valor} defaultChecked={trib.regimen === r.valor} className="mt-0.5 size-5 shrink-0 accent-acento" />
                    <span>
                      <span className="block font-semibold">{r.t}</span>
                      <span className="text-[15px] text-slate-600">{r.detalle}</span>
                    </span>
                  </label>
                ))}
              </div>
              <label className="mt-3 flex cursor-pointer items-start gap-3 text-[15px]">
                <input type="checkbox" name="reaplicar" className="mt-0.5 size-5 shrink-0 accent-acento" />
                <span>Aplicar también a los cobros de este mes que aún no tienen boleta. <span className="text-slate-600">Los meses anteriores no cambian.</span></span>
              </label>
              <p className="mt-3 text-sm text-slate-600">Con empresa puedes marcar en <Link className="enlace" href="/panel/servicios">Prestaciones</Link> cuáles llevan IVA y cuáles no.</p>
            </fieldset>
          </div>
          <div className="rounded-b-xl border-t border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">
            <button className="btn">Guardar perfil</button>
          </div>
        </Formulario>

        <aside aria-label="Vista previa" className="xl:sticky xl:top-8">
          <p className="mb-2 text-sm font-semibold text-slate-600">Así te ven en el buscador</p>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-3">
              <span className="insignia size-12 text-base">{iniciales}</span>
              <div className="min-w-0">
                <p className="truncate font-bold">{perfil.nombre}</p>
                <p className="truncate text-sm text-slate-600">{esp?.nombre}{pro?.titulo ? `, ${pro.titulo}` : ""}</p>
              </div>
            </div>
            <p className="mt-4 line-clamp-4 text-[15px] text-slate-700">{pro?.bio || "Aquí aparecerá tu presentación."}</p>
            <p className="mt-4 flex items-center gap-1.5 text-sm text-slate-600">
              <Ubicacion className="size-4 shrink-0" />
              {pro?.comuna || "Comuna sin indicar"}
            </p>
            {pro?.registro_sis && <p className="mt-1 text-sm text-slate-600">Registro SIS {pro.registro_sis}</p>}
          </div>
          <Link href={`/profesionales/${id}`} className="enlace mt-3 inline-block text-[15px]">Abrir mi página pública</Link>
        </aside>
      </div>
    </div>
  );
}
