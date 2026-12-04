# Régimen tributario en Mis ingresos (CU-17)

La profesional elige en **Mi perfil → Cómo boleteas** uno de tres regímenes. Con él, *Mis ingresos*,
el *Cierre del día* y el Excel muestran **bruto, impuesto (IVA o retención) y lo que queda**.

| Régimen | Quién | IVA | Retención | Te queda |
|---|---|---|---|---|
| Boleta de honorarios | Persona natural (2ª categoría, art. 42 N°2 LIR) | No | 15,25% en 2026, 16% en 2027, 17% desde 2028 | bruto − retención |
| Empresa exenta de IVA | Sociedad o empresa con prestaciones de salud ambulatorias | No (art. 12 E N°20 DL 825) | No | bruto |
| Empresa afecta a IVA | Empresa que cobra IVA | 19% incluido en el precio (art. 14 DL 825) | No | bruto / 1,19 |

Con régimen de empresa, cada prestación puede marcarse **exenta** o **con IVA** en *Prestaciones*
(por ejemplo, una ecografía estética, servicios de laboratorio o la venta de insumos aparte no
entran en la exención de salud ambulatoria). Si la prestación no dice nada, manda el perfil.
Con honorarios no hay IVA en ninguna prestación.

## Reglas de cálculo

- Cada cobro guarda el régimen con que se registró (`pagos.regimen`, `pagos.afecto_iva`), puesto
  por un trigger en la base de datos. Cambiar el perfil no reescribe meses anteriores.
- Al guardar el perfil se puede marcar "Aplicar también a los cobros de este mes que aún no tienen
  boleta" (`reaplicar_regimen`). Lo ya boleteado no cambia.
- Los cobros anteriores a esta función quedan como honorarios, que es como se calculaban.
- IVA incluido: `neto = round(bruto × 100 / 119)`, `iva = bruto − neto` (suman exacto).
- La retención y el IVA del mes se calculan sobre la suma de cada tipo, para redondear una vez.
- El régimen es un dato privado: vive en `datos_tributarios` (RLS: solo la dueña), no en
  `profesionales`, que es pública.

## Fuentes (SII, consultadas el 4-dic-2026)

- Retención 2026 de 15,25%, 16% en 2027 y 17% en 2028:
  [SII, noticia 26-dic-2025](https://www.sii.cl/noticias/2025/261225noti01smn.htm) y
  [FAQ ¿Quiénes están obligados a retener el 15,25%?](https://www.sii.cl/preguntas_frecuentes/impuestos_mensuales/001_130_5316.htm)
  (retienen personas jurídicas y contribuyentes de 1ª categoría con contabilidad; si la paciente
  es persona natural, no retiene).
- Exención de IVA de los ingresos del art. 42 N°2 LIR y de sociedades de profesionales
  (art. 12 E N°8) y de prestaciones de salud ambulatorias (art. 12 E N°20), Ley 21.420:
  [Circular SII N°50 de 2022](https://www.sii.cl/normativa_legislacion/circulares/2022/circu50.pdf).
  La exención de salud ambulatoria no depende de la forma de la sociedad (SpA, EIRL, etc.),
  incluye insumos usados en la prestación y excluye laboratorios.
- [SII, IVA a los servicios](https://www.sii.cl/destacados/iva_prestacion_servicios/): consultas
  médicas, odontológicas, psicólogos, kinesiólogos y otras ambulatorias no pagan IVA; personas
  naturales con boleta de honorarios: "no hay cambios para ti".
- Tasa de IVA 19%: art. 14 del DL 825.

Esto es una estimación para ordenar las cuentas; no reemplaza la asesoría de un contador.
