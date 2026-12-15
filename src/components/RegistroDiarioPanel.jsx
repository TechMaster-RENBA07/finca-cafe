import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import {
  Calendar,
  Lock,
  Unlock,
  Plus,
  Minus,
  Trash2,
  Coffee,
  Clock,
  ChevronDown,
  ChevronUp,
  Save,
} from 'lucide-react'

function obtenerFechaHoy() {
  const hoy = new Date()
  const y = hoy.getFullYear()
  const m = String(hoy.getMonth() + 1).padStart(2, '0')
  const d = String(hoy.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export default function RegistroDiarioPanel({
  config,
  fecha,
  onChangeFecha,
  onIrAsistencia,
}) {
  const [trabajadores, setTrabajadores] = useState([])
  const [avances, setAvances] = useState([])
  const [asistencias, setAsistencias] = useState([])
  const [estadoDia, setEstadoDia] = useState('ABIERTO')
  const [cargando, setCargando] = useState(true)
  const [cantidadesCustom, setCantidadesCustom] = useState({})
  const [editados, setEditados] = useState({})
  const [entregasAbiertas, setEntregasAbiertas] = useState({})
  const [procesandoId, setProcesandoId] = useState(null)
  const [confirmacionCierre, setConfirmacionCierre] = useState(null)

  useEffect(() => {
    cargarDatosDelDia()
  }, [fecha])

  async function cargarDatosDelDia() {
    setCargando(true)
    const [resTrab, resAvance, resAsist, resCierre] = await Promise.all([
      supabase
        .from('trabajadores')
        .select('*')
        .eq('activo', true)
        .order('nombre', { ascending: true }),
      supabase
        .from('registros_avance')
        .select('*')
        .eq('fecha', fecha)
        .order('created_at', { ascending: true }),
      supabase.from('asistencias_jornal').select('*').eq('fecha', fecha),
      supabase.from('cierres_diarios').select('*').eq('fecha', fecha).maybeSingle(),
    ])

    setTrabajadores(resTrab.data || [])
    setAvances(resAvance.data || [])
    setEditados({})
    setAsistencias(resAsist.data || [])
    setEstadoDia(resCierre.data?.estado || 'ABIERTO')
    setCargando(false)
  }

  const diaCerrado = estadoDia === 'CERRADO'
  const esHoy = fecha === obtenerFechaHoy()

  function getPrecioLata(t) {
    if (t.precio_lata_personalizado != null) return Number(t.precio_lata_personalizado)
    return Number(config?.precio_lata_global || 0)
  }

  async function agregarLatas(trabajador, cantidad) {
    if (diaCerrado) return
    const num = Number(cantidad)
    if (!num || num <= 0) return

    setProcesandoId(trabajador.id)
    const { error } = await supabase.from('registros_avance').insert([
      {
        trabajador_id: trabajador.id,
        fecha,
        cantidad_latas: num,
        precio_unitario_aplicado: getPrecioLata(trabajador),
      },
    ])

    setProcesandoId(null)
    if (error) {
      alert('Error al registrar latas: ' + error.message)
      return
    }

    setCantidadesCustom((prev) => ({ ...prev, [trabajador.id]: '' }))
    cargarDatosDelDia()
  }

  // Resta 1 lata del último registro del trabajador para mantener 100% sincronía con la BD y el PDF
  async function restarUnaLata(trabajador) {
    if (diaCerrado) return
    const registrosT = avances.filter((r) => r.trabajador_id === trabajador.id)
    if (registrosT.length === 0) return

    const ultimo = registrosT[registrosT.length - 1]
    setProcesandoId(trabajador.id)

    let error
    if (Number(ultimo.cantidad_latas) > 1) {
      const res = await supabase
        .from('registros_avance')
        .update({ cantidad_latas: Number(ultimo.cantidad_latas) - 1 })
        .eq('id', ultimo.id)
      error = res.error
    } else {
      const res = await supabase
        .from('registros_avance')
        .delete()
        .eq('id', ultimo.id)
      error = res.error
    }

    setProcesandoId(null)
    if (error) {
      alert('Error al restar lata: ' + error.message)
      return
    }
    cargarDatosDelDia()
  }

  async function reemplazarTotalLatas(trabajador) {
    if (diaCerrado) return
    const valorTexto = editados[trabajador.id]
    if (valorTexto === undefined || valorTexto === '') return

    const nuevoTotal = Number(valorTexto)
    if (Number.isNaN(nuevoTotal) || nuevoTotal < 0) return

    const totalActual = avances
      .filter((r) => r.trabajador_id === trabajador.id)
      .reduce((acc, r) => acc + Number(r.cantidad_latas), 0)
    if (nuevoTotal === totalActual) return

    setProcesandoId(trabajador.id)

    const { error: errDel } = await supabase
      .from('registros_avance')
      .delete()
      .eq('trabajador_id', trabajador.id)
      .eq('fecha', fecha)

    if (errDel) {
      setProcesandoId(null)
      alert('Error al reemplazar registros: ' + errDel.message)
      return
    }

    if (nuevoTotal > 0) {
      const { error: errIns } = await supabase.from('registros_avance').insert([
        {
          trabajador_id: trabajador.id,
          fecha,
          cantidad_latas: nuevoTotal,
          precio_unitario_aplicado: getPrecioLata(trabajador),
        },
      ])

      if (errIns) {
        setProcesandoId(null)
        alert('Error al guardar nuevo total: ' + errIns.message)
        return
      }
    }

    setProcesandoId(null)
    setEditados((prev) => {
      const copia = { ...prev }
      delete copia[trabajador.id]
      return copia
    })
    cargarDatosDelDia()
  }

  async function eliminarRegistroAvance(id) {
    if (diaCerrado) return
    const { error } = await supabase.from('registros_avance').delete().eq('id', id)
    if (error) {
      alert('Error al eliminar registro: ' + error.message)
      return
    }
    cargarDatosDelDia()
  }

  async function cambiarEstadoCierre() {
    const nuevoEstado = diaCerrado ? 'ABIERTO' : 'CERRADO'

    const { error } = await supabase.from('cierres_diarios').upsert({
      fecha,
      estado: nuevoEstado,
      cerrado_at: nuevoEstado === 'CERRADO' ? new Date().toISOString() : null,
    })

    if (error) {
      alert('Error al actualizar cierre: ' + error.message)
      return
    }
    setEstadoDia(nuevoEstado)
  }

  function solicitarCambioEstadoCierre() {
    const nuevoEstado = diaCerrado ? 'ABIERTO' : 'CERRADO'
    setConfirmacionCierre({
      titulo: diaCerrado ? 'Reabrir el día' : 'Cerrar el conteo del día',
      mensaje: diaCerrado
        ? `¿Reabrir el conteo del ${fecha} para permitir ediciones?`
        : `¿Cerrar el conteo del ${fecha}? Ya no se podrán agregar ni borrar registros en esta fecha.`,
      accion: nuevoEstado === 'CERRADO' ? 'Cerrar día' : 'Reabrir día',
    })
  }

  async function confirmarCambioEstadoCierre() {
    setConfirmacionCierre(null)
    await cambiarEstadoCierre()
  }

  function toggleEntregas(id) {
    setEntregasAbiertas((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  // IDs de los trabajadores marcados con el check "No vino"
  const idsFaltaron = new Set(
    asistencias.filter((a) => a.observacion === 'FALTO').map((a) => a.trabajador_id)
  )

  // Solo aparecen en Registro Diario los de AVANCE que NO faltaron hoy
  const trabAvance = trabajadores.filter(
    (t) => t.modalidad === 'AVANCE' && !idsFaltaron.has(t.id)
  )
  const trabJornal = trabajadores.filter((t) => t.modalidad !== 'AVANCE')
  const totalAsistieron = asistencias.filter((a) => a.observacion !== 'FALTO').length

  const totalLatasDia = avances.reduce((acc, r) => acc + Number(r.cantidad_latas), 0)
  const totalSolesAvance = avances.reduce(
    (acc, r) => acc + Number(r.cantidad_latas) * Number(r.precio_unitario_aplicado),
    0
  )

  return (
    <div className="mx-auto w-full max-w-4xl min-w-0 space-y-5">
      {/* Barra de fecha y cierre */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-3 shadow-xs sm:p-4 md:flex-row md:items-center">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider font-semibold text-stone-400">
              Fecha de trabajo
            </label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={fecha}
                onChange={(e) => onChangeFecha(e.target.value)}
                className="font-bold text-stone-800 text-base focus:outline-none cursor-pointer"
              />
              {esHoy && (
                <span className="text-xs font-medium text-stone-400">Hoy</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full ${
              diaCerrado
                ? 'bg-red-100 text-red-700'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                diaCerrado ? 'bg-red-500' : 'bg-emerald-500'
              }`}
            />
            {diaCerrado ? 'DÍA CERRADO' : 'CONTEO ABIERTO'}
          </span>

          <button
            onClick={solicitarCambioEstadoCierre}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full font-semibold text-sm transition cursor-pointer ${
              diaCerrado
                ? 'border border-stone-300 text-stone-700 hover:bg-stone-50'
                : 'border border-red-200 bg-red-100 text-red-700 hover:bg-red-200'
            }`}
          >
            {diaCerrado ? (
              <>
                <Unlock className="w-4 h-4" /> Reabrir día
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" /> Cerrar día
              </>
            )}
          </button>
        </div>
      </div>

      {/* 3 Tarjetas KPI */}
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 text-center shadow-xs">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-stone-400">
            Total Latas
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-amber-700 mt-1">
            {totalLatasDia}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 text-center shadow-xs">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-stone-400">
            Pago Avance
          </p>
          <p className="text-xl sm:text-3xl font-extrabold text-emerald-700 mt-1">
            S/ {totalSolesAvance.toFixed(2)}
          </p>
        </div>

        <button
          type="button"
          onClick={onIrAsistencia}
          className="bg-sky-50/70 hover:bg-sky-50 rounded-2xl border border-sky-200 p-4 text-center shadow-xs transition cursor-pointer"
        >
          <p className="text-[11px] uppercase tracking-wider font-semibold text-sky-700">
            Asistencias
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-sky-700 mt-1">
            {totalAsistieron}/{trabajadores.length}
          </p>
          <p className="text-[11px] font-medium text-sky-600 mt-0.5">
            Ir a marcar →
          </p>
        </button>
      </div>

      {/* Sección Cosecha por Avance */}
      {cargando ? (
        <p className="text-center text-stone-500 py-8">Cargando registros del día...</p>
      ) : (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-stone-800 flex items-center gap-2">
              <Coffee className="w-5 h-5 text-amber-700" />
              Cosecha por Avance (Latas)
            </h3>
            <span className="text-xs text-stone-400">Ajusta con − / +</span>
          </div>

          {trabAvance.length === 0 ? (
            <div className="bg-white rounded-2xl border border-stone-200 p-6 text-center text-sm text-stone-500">
              No hay trabajadores activos en modalidad AVANCE.
            </div>
          ) : (
            <div className="space-y-3">
              {trabAvance.map((t) => {
                const registrosT = avances.filter((r) => r.trabajador_id === t.id)
                const totalLatas = registrosT.reduce(
                  (acc, r) => acc + Number(r.cantidad_latas),
                  0
                )
                const totalSoles = registrosT.reduce(
                  (acc, r) =>
                    acc + Number(r.cantidad_latas) * Number(r.precio_unitario_aplicado),
                  0
                )
                const precioActual = getPrecioLata(t)
                const esPersonalizado = t.precio_lata_personalizado != null
                const abierto = !!entregasAbiertas[t.id]

                return (
                  <div
                    key={t.id}
                    className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden"
                  >
                    {/* Fila principal: Nombre + Stepper -/+ + Total S/ */}
                    <div className="flex flex-col justify-between gap-4 p-3 sm:p-4 md:flex-row md:items-center">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-stone-800 text-lg">
                            {t.nombre}
                          </h4>
                          <span
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                              esPersonalizado
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {esPersonalizado ? 'Personalizado' : 'Global'}
                          </span>
                        </div>
                        <p className="text-xs text-stone-500 mt-0.5">
                          Tarifa: S/ {precioActual.toFixed(2)} / lata
                        </p>
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 md:justify-end md:gap-5">
                        {/* Stepper - / + con edición directa y botón Guardar */}
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <div className="inline-flex items-center gap-1 bg-stone-50 border border-stone-200 rounded-xl p-1">
                            <button
                              disabled={
                                diaCerrado || procesandoId === t.id || totalLatas <= 0
                              }
                              onClick={() => restarUnaLata(t)}
                              className="w-9 h-9 rounded-lg bg-white hover:bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-700 cursor-pointer disabled:opacity-40"
                              title="Restar 1 lata"
                            >
                              <Minus className="w-4 h-4" />
                            </button>

                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              disabled={diaCerrado || procesandoId === t.id}
                              value={
                                editados[t.id] !== undefined
                                  ? editados[t.id]
                                  : totalLatas
                              }
                              onChange={(e) =>
                                setEditados((prev) => ({
                                  ...prev,
                                  [t.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  reemplazarTotalLatas(t)
                                }
                              }}
                              className="w-14 text-center font-extrabold text-lg text-stone-800 bg-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 rounded-lg py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />

                            <button
                              disabled={diaCerrado || procesandoId === t.id}
                              onClick={() => agregarLatas(t, 1)}
                              className="w-9 h-9 rounded-lg bg-emerald-700 hover:bg-emerald-800 flex items-center justify-center text-white cursor-pointer disabled:opacity-40"
                              title="Sumar 1 lata"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>

                          {!diaCerrado &&
                            editados[t.id] !== undefined &&
                            editados[t.id] !== '' &&
                            Number(editados[t.id]) !== totalLatas && (
                              <button
                                type="button"
                                disabled={procesandoId === t.id}
                                onClick={() => reemplazarTotalLatas(t)}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
                                title="Guardar y reemplazar el total de hoy"
                              >
                                <Save className="w-3.5 h-3.5" />
                                Guardar
                              </button>
                            )}
                        </div>

                        {/* Monto sincronizado */}
                        <div className="min-w-[85px] text-left md:min-w-[95px] md:text-right">
                          <div className="text-lg font-extrabold text-emerald-700 leading-tight">
                            S/ {totalSoles.toFixed(2)}
                          </div>
                          <div className="text-xs text-stone-400">
                            {totalLatas} {totalLatas === 1 ? 'lata' : 'latas'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Fila de suma rápida (+1 +2 +5 +10 y Otra) */}
                    {!diaCerrado && (
                      <div className="px-4 py-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 bg-stone-50/40">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs text-stone-400 mr-1">
                            Sumar rápido:
                          </span>
                          {[1, 2, 5, 10].map((cant) => (
                            <button
                              key={cant}
                              disabled={procesandoId === t.id}
                              onClick={() => agregarLatas(t, cant)}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs border border-amber-200 transition cursor-pointer disabled:opacity-50"
                            >
                              +{cant}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            placeholder="Otra"
                            value={cantidadesCustom[t.id] || ''}
                            onChange={(e) =>
                              setCantidadesCustom((prev) => ({
                                ...prev,
                                [t.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                agregarLatas(t, cantidadesCustom[t.id])
                              }
                            }}
                            className="w-20 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                          <button
                            disabled={
                              procesandoId === t.id || !cantidadesCustom[t.id]
                            }
                            onClick={() => agregarLatas(t, cantidadesCustom[t.id])}
                            className="p-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer disabled:opacity-40"
                            title="Sumar cantidad"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Desplegable de entregas de hoy */}
                    {registrosT.length > 0 && (
                      <div className="border-t border-stone-100 bg-stone-50/70">
                        <button
                          type="button"
                          onClick={() => toggleEntregas(t.id)}
                          className="w-full px-4 py-2 flex items-center justify-between text-xs font-medium text-stone-500 hover:text-stone-700 cursor-pointer"
                        >
                          <span>Ver entregas de hoy ({registrosT.length})</span>
                          {abierto ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>

                        {abierto && (
                          <div className="px-4 pb-3 space-y-1.5">
                            {registrosT.map((r) => (
                              <div
                                key={r.id}
                                className="flex items-center justify-between text-xs text-stone-600 bg-white border border-stone-200/70 rounded-lg px-3 py-1.5"
                              >
                                <span className="flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-stone-400" />
                                  {new Date(r.created_at).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                  <strong className="text-stone-800 ml-1">
                                    +{r.cantidad_latas} latas
                                  </strong>
                                </span>
                                {!diaCerrado && (
                                  <button
                                    onClick={() => eliminarRegistroAvance(r.id)}
                                    className="text-stone-400 hover:text-red-600 cursor-pointer"
                                    title="Quitar entrega"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {confirmacionCierre && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
          onClick={() => setConfirmacionCierre(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cierre-modal-titulo"
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              {diaCerrado ? (
                <Unlock className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <h3
              id="cierre-modal-titulo"
              className="text-lg font-bold text-stone-800"
            >
              {confirmacionCierre.titulo}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              {confirmacionCierre.mensaje}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmacionCierre(null)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarCambioEstadoCierre}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-800"
              >
                {confirmacionCierre.accion}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}