import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import {
  Check,
  Calendar,
  Lock,
  Unlock,
  CheckCheck,
  Save,
  Eye,
} from 'lucide-react'

function obtenerFechaHoy() {
  const hoy = new Date()
  const y = hoy.getFullYear()
  const m = String(hoy.getMonth() + 1).padStart(2, '0')
  const d = String(hoy.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export default function AsistenciaPanel({ config, fecha, onChangeFecha }) {
  const [trabajadores, setTrabajadores] = useState([])
  const [asistencias, setAsistencias] = useState([])
  const [asistenciaCerrada, setAsistenciaCerrada] = useState(false)
  const [diaCerrado, setDiaCerrado] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [procesandoId, setProcesandoId] = useState(null)
  const [modal, setModal] = useState(null)

  const hoy = obtenerFechaHoy()
  const esFechaPasada = fecha < hoy
  const soloLectura = esFechaPasada || asistenciaCerrada || diaCerrado

  function mostrarAviso(titulo, mensaje) {
    setModal({ titulo, mensaje, accion: null })
  }

  useEffect(() => {
    cargarDatos()
  }, [fecha])

  async function cargarDatos() {
    setCargando(true)
    const [resTrab, resAsist, resCierre] = await Promise.all([
      supabase
        .from('trabajadores')
        .select('*')
        .eq('activo', true)
        .order('nombre', { ascending: true }),
      supabase.from('asistencias_jornal').select('*').eq('fecha', fecha),
      supabase.from('cierres_diarios').select('*').eq('fecha', fecha).maybeSingle(),
    ])

    setTrabajadores(resTrab.data || [])
    setAsistencias(resAsist.data || [])
    setAsistenciaCerrada(!!resCierre.data?.asistencia_cerrada)
    setDiaCerrado(resCierre.data?.estado === 'CERRADO')
    setCargando(false)
  }

  function getValorDia(t) {
    if (t.modalidad === 'AVANCE' || t.modalidad === 'MENSUAL') return 0
    if (t.pago_personalizado != null) return Number(t.pago_personalizado)
    return Number(config?.precio_jornal_global || 0)
  }

  async function marcarEstado(t, estadoDeseado) {
    if (soloLectura) return
    setProcesandoId(t.id)

    const existente = asistencias.find((a) => a.trabajador_id === t.id)

    if (existente && existente.observacion === estadoDeseado) {
      const { error } = await supabase
        .from('asistencias_jornal')
        .delete()
        .eq('id', existente.id)
      if (error) mostrarAviso('Error al actualizar', error.message)
    } else {
      const payload = {
        trabajador_id: t.id,
        fecha,
        valor_dia: estadoDeseado === 'ASISTIO' ? getValorDia(t) : 0,
        observacion: estadoDeseado,
      }

      const { error } = await supabase
        .from('asistencias_jornal')
        .upsert(payload, { onConflict: 'trabajador_id,fecha' })
      if (error) mostrarAviso('Error al guardar asistencia', error.message)
    }

    setProcesandoId(null)
    cargarDatos()
  }

  async function marcarTodosAsistieron() {
    if (soloLectura || trabajadores.length === 0) return
    setProcesandoId('TODOS')

    const filas = trabajadores.map((t) => ({
      trabajador_id: t.id,
      fecha,
      valor_dia: getValorDia(t),
      observacion: 'ASISTIO',
    }))

    const { error } = await supabase
      .from('asistencias_jornal')
      .upsert(filas, { onConflict: 'trabajador_id,fecha' })

    setProcesandoId(null)
    if (error) {
      mostrarAviso('Error al marcar todos', error.message)
      return
    }
    cargarDatos()
  }

  function solicitarCierreLista() {
    if (soloLectura || trabajadores.length === 0) return

    const sinMarcar = trabajadores.filter(
      (t) => !asistencias.some((a) => a.trabajador_id === t.id)
    )
    const mensaje =
      sinMarcar.length > 0
        ? `Hay ${sinMarcar.length} trabajador(es) sin marcar y se guardarán como "No vino (Faltó)".\n\n¿Seguro que quieres guardar y cerrar la lista de asistencia del ${fecha}?`
        : `¿Seguro que quieres guardar y cerrar la lista de asistencia del ${fecha}?`

    setModal({
      titulo: 'Confirmar guardado',
      mensaje,
      accion: 'CERRAR',
      textoConfirmar: 'Sí, guardar y cerrar',
    })
  }

  async function guardarYCerrarLista() {
    if (soloLectura || trabajadores.length === 0) return

    const sinMarcar = trabajadores.filter(
      (t) => !asistencias.some((a) => a.trabajador_id === t.id)
    )

    setProcesandoId('CERRAR')

    // 1. Marcar como FALTO a quienes quedaron sin marcar
    if (sinMarcar.length > 0) {
      const faltas = sinMarcar.map((t) => ({
        trabajador_id: t.id,
        fecha,
        valor_dia: 0,
        observacion: 'FALTO',
      }))

      const { error: errFaltas } = await supabase
        .from('asistencias_jornal')
        .upsert(faltas, { onConflict: 'trabajador_id,fecha' })

      if (errFaltas) {
        setProcesandoId(null)
        mostrarAviso('Error al registrar faltas', errFaltas.message)
        return
      }
    }

    // 2. Cerrar la lista de asistencia en cierres_diarios
    const { error: errCierre } = await supabase.from('cierres_diarios').upsert(
      {
        fecha,
        asistencia_cerrada: true,
      },
      { onConflict: 'fecha' }
    )

    setProcesandoId(null)
    if (errCierre) {
      mostrarAviso('Error al cerrar lista', errCierre.message)
      return
    }

    cargarDatos()
  }

  function solicitarReapertura() {
    if (!asistenciaCerrada || diaCerrado || esFechaPasada) return

    setModal({
      titulo: 'Reabrir lista de asistencia',
      mensaje: `¿Seguro que quieres reabrir la lista del ${fecha}? Solo se habilitará la edición para esta fecha.`,
      accion: 'REABRIR',
      textoConfirmar: 'Reabrir lista',
    })
  }

  async function reabrirLista() {
    if (!asistenciaCerrada || diaCerrado || esFechaPasada) return
    setProcesandoId('REABRIR')
    const { error } = await supabase.from('cierres_diarios').upsert(
      {
        fecha,
        asistencia_cerrada: false,
      },
      { onConflict: 'fecha' }
    )

    setProcesandoId(null)
    if (error) {
      mostrarAviso('Error al reabrir lista', error.message)
      return
    }
    cargarDatos()
  }

  async function confirmarModal() {
    const accion = modal?.accion
    setModal(null)
    if (accion === 'CERRAR') await guardarYCerrarLista()
    if (accion === 'REABRIR') await reabrirLista()
  }

  const totalAsistieron = asistencias.filter((a) => a.observacion !== 'FALTO').length
  const totalFaltaron = trabajadores.length - totalAsistieron

  return (
    <div className="mx-auto w-full max-w-3xl min-w-0 space-y-5">
      {/* Cabecera con selector de fecha */}
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div>
          <h2 className="text-xl font-bold text-stone-800">Control de Asistencia</h2>
          <p className="text-sm text-stone-500">
            {soloLectura
              ? 'Modo solo lectura: revisa quién asistió y quién faltó en esta fecha.'
              : 'Marca a todo el personal y presiona "Guardar y cerrar lista" al terminar.'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {esFechaPasada && (
            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-full bg-stone-200 text-stone-700">
              <Eye className="w-3.5 h-3.5" /> Fecha pasada
            </span>
          )}
          {!esFechaPasada && (asistenciaCerrada || diaCerrado) && (
            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-full bg-red-100 text-red-700">
              <Lock className="w-3.5 h-3.5" /> Lista cerrada
            </span>
          )}
          {asistenciaCerrada && !diaCerrado && !esFechaPasada && (
            <button
              type="button"
              disabled={procesandoId === 'REABRIR'}
              onClick={solicitarReapertura}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full bg-emerald-100 hover:bg-emerald-200 text-emerald-800 transition cursor-pointer disabled:opacity-50"
            >
              <Unlock className="w-3.5 h-3.5" />
              {procesandoId === 'REABRIR' ? 'Reabriendo...' : 'Reabrir lista'}
            </button>
          )}
          <label className="inline-flex items-center gap-2 bg-sky-50 border border-sky-200 text-sky-800 px-3 py-1.5 rounded-full text-sm font-semibold cursor-pointer">
            <Calendar className="w-4 h-4 text-sky-600" />
            <input
              type="date"
              value={fecha}
              onChange={(e) => onChangeFecha(e.target.value)}
              className="bg-transparent focus:outline-none cursor-pointer font-semibold"
            />
          </label>
        </div>
      </div>

      {/* Barra de resumen y acciones */}
      {!cargando && trabajadores.length > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 shadow-xs sm:flex-row sm:items-center">
          <div className="flex items-center gap-4 text-sm">
            <span className="text-stone-600">
              Asistieron:{' '}
              <strong className="text-emerald-700">
                {totalAsistieron} / {trabajadores.length}
              </strong>
            </span>
            {soloLectura && (
              <span className="text-stone-600">
                Faltaron: <strong className="text-red-600">{totalFaltaron}</strong>
              </span>
            )}
          </div>

        </div>
      )}

      {/* Lista completa de trabajadores */}
      {cargando ? (
        <p className="text-center text-stone-500 py-8">Cargando personal...</p>
      ) : trabajadores.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-stone-500 text-sm">
          No hay trabajadores activos registrados.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs divide-y divide-stone-100">
          {trabajadores.map((t) => {
            const reg = asistencias.find((a) => a.trabajador_id === t.id)
            const asistio = reg && reg.observacion !== 'FALTO'
            const falto = reg ? reg.observacion === 'FALTO' : soloLectura

            return (
              <div
                key={t.id}
                className="flex items-center justify-between gap-2 px-3 py-3 transition sm:gap-3 sm:px-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3
                      className={`font-bold text-base truncate ${
                        falto ? 'text-red-700' : 'text-stone-800'
                      }`}
                    >
                      {t.nombre}
                    </h3>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        t.modalidad === 'AVANCE'
                          ? 'bg-amber-100 text-amber-800'
                          : t.modalidad === 'JORNAL'
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-purple-100 text-purple-800'
                      }`}
                    >
                      {t.modalidad}
                    </span>
                  </div>
                </div>

                {/* Si es solo lectura muestra solo la insignia de estado */}
                {soloLectura ? (
                  <span
                    className={`inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold sm:border-transparent ${
                      asistio
                        ? 'border-emerald-300 bg-transparent text-emerald-800 sm:bg-emerald-100'
                        : 'border-red-300 bg-transparent text-red-700 sm:bg-red-100'
                    }`}
                  >
                    {asistio ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Asistió
                      </>
                    ) : (
                      'Faltó'
                    )}
                  </span>
                ) : (
                  <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                    <button
                      disabled={procesandoId === t.id}
                      onClick={() => marcarEstado(t, 'ASISTIO')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-semibold text-xs sm:text-sm transition cursor-pointer disabled:opacity-50 ${
                        asistio
                          ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                          : 'bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300'
                      }`}
                    >
                      {asistio ? (
                        <>
                          <Check className="w-4 h-4" /> Asistió
                        </>
                      ) : (
                        'Asistió'
                      )}
                    </button>

                    <label
                      title="Marcar si no vino hoy"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold select-none cursor-pointer transition ${
                        falto
                          ? 'bg-red-100 border-red-300 text-red-700'
                          : 'bg-stone-50 border-stone-200 text-stone-500 hover:bg-stone-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={procesandoId === t.id}
                        checked={!!falto}
                        onChange={() => marcarEstado(t, 'FALTO')}
                        className="w-3.5 h-3.5 accent-red-600 cursor-pointer"
                      />
                      <span>No vino</span>
                    </label>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {!cargando && trabajadores.length > 0 && !soloLectura && (
        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={procesandoId !== null}
            onClick={marcarTodosAsistieron}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold text-sm transition cursor-pointer disabled:opacity-50"
          >
            <CheckCheck className="w-4 h-4" />
            {procesandoId === 'TODOS'
              ? 'Marcando...'
              : 'Marcar todos asistieron'}
          </button>

          <button
            type="button"
            disabled={procesandoId !== null}
            onClick={solicitarCierreLista}
            // color boton
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm transition cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {procesandoId === 'CERRAR'
              ? 'Guardando...'
              : 'Guardar y cerrar lista'}
          </button>
        </div>
      )}

      {modal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
          onClick={() => setModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="asistencia-modal-titulo"
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="asistencia-modal-titulo"
              className="text-lg font-bold text-stone-800"
            >
              {modal.titulo}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-600 whitespace-pre-line">
              {modal.mensaje}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              {modal.accion && (
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-100"
                >
                  Cancelar
                </button>
              )}
              <button
                type="button"
                autoFocus
                onClick={confirmarModal}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-800"
              >
                {modal.textoConfirmar || 'Entendido'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}