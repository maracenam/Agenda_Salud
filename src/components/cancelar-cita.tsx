import { cancelarCita } from "@/lib/acciones-citas";

/**
 * Cancelar una cita no se puede deshacer y avisa por email, así que pide un segundo toque.
 * Usa <details> para funcionar sin JavaScript, igual que "Borrar" en Plantillas. Con flotante=false
 * la confirmación se abre debajo, dentro del flujo (para filas angostas en el celular).
 */
export function CancelarCita({ cita, volver, aviso, claseBoton = "", flotante = true }: { cita: string; volver: string; aviso: string; claseBoton?: string; flotante?: boolean }) {
  return (
    <details className="relative">
      <summary className={`btn-peligro list-none [&::-webkit-details-marker]:hidden ${claseBoton}`}>Cancelar</summary>
      <form action={cancelarCita} className={`${flotante ? "absolute right-0 z-10" : "max-w-full"} mt-2 w-64 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-lg`}>
        <input type="hidden" name="cita" value={cita} />
        <input type="hidden" name="volver" value={volver} />
        {/* span y no p: en Mis citas la tarjeta pinta de blanco los <p> */}
        <span className="block text-sm text-slate-700">{aviso}</span>
        <button className="btn mt-3 w-full bg-red-800 hover:bg-red-900">Sí, cancelar la hora</button>
      </form>
    </details>
  );
}
