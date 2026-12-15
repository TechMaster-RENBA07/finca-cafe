import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import {
  UserPlus,
  Pencil,
  Search,
  X,
  Phone,
  Trash2,
} from 'lucide-react'

const FORM_INICIAL = {
  id: null,
  nombre: '',
  telefono: '',
  modalidad: 'AVANCE',
  precio_lata_personalizado: '',
  pago_personalizado: '',
  activo: true,
}

export default function TrabajadoresPanel({ config }) {
  const [trabajadores, setTrabajadores] = useState([])
  const [cargando, setCargando] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const [filtroModalidad, setFiltroModalidad] = useState('TODOS')
  const [form, setForm] = useState(FORM_INICIAL)
  const [mostrarModal, setMostrarModal] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [trabajadorAEliminar, setTrabajadorAEliminar] = useState(null)
  const [eliminando, setEliminando] = useState(false)

  useEffect(() => {
    cargarTrabajadores()
  }, [])

  // Cerrar modal con tecla Escape
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && mostrarModal) {
        setMostrarModal(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mostrarModal])

  async function cargarTrabajadores() {
    setCargando(true)
    const { data, error } = await supabase
      .from('trabajadores')
      .select('*')
      .order('activo', { ascending: false })
      .order('nombre', { ascending: true })

    if (error) {
      alert('Error cargando trabajadores: ' + error.message)
    } else {
      setTrabajadores(data || [])
    }
    setCargando(false)
  }

  function abrirNuevo() {
    setForm(FORM_INICIAL)
    setMostrarModal(true)
  }

  function abrirEditar(t) {
    setForm({
      id: t.id,
      nombre: t.nombre,
      telefono: t.telefono || '',
      modalidad: t.modalidad,
      precio_lata_personalizado: t.precio_lata_personalizado ?? '',
      pago_personalizado: t.pago_personalizado ?? '',
      activo: t.activo,
    })
    setMostrarModal(true)
  }

  async function handleGuardar(e) {
    e.preventDefault()
    setGuardando(true)

    const payload = {
      nombre: form.nombre.trim(),
      telefono: form.telefono.trim() || null,
      modalidad: form.modalidad,
      precio_lata_personalizado:
        form.modalidad === 'AVANCE' && form.precio_lata_personalizado !== ''
          ? Number(form.precio_lata_personalizado)
          : null,
      pago_personalizado:
        form.modalidad !== 'AVANCE' && form.pago_personalizado !== ''
          ? Number(form.pago_personalizado)
          : null,
      activo: form.activo,
    }

    let error
    if (form.id) {
      const res = await supabase
        .from('trabajadores')
        .update(payload)
        .eq('id', form.id)
      error = res.error
    } else {
      const res = await supabase.from('trabajadores').insert([payload])
      error = res.error
    }

    setGuardando(false)
    if (error) {
      alert('Error al guardar trabajador: ' + error.message)
      return
    }

    setMostrarModal(false)
    setForm(FORM_INICIAL)
    cargarTrabajadores()
  }

  async function eliminarTrabajador(t) {
    setEliminando(true)
    const { error } = await supabase.from('trabajadores').delete().eq('id', t.id)
    setEliminando(false)
    setTrabajadorAEliminar(null)
    if (error) {
      alert('Error al eliminar trabajador: ' + error.message)
      return
    }
    cargarTrabajadores()
  }

  const filtrados = trabajadores.filter((t) => {
    const coincideNombre = t.nombre.toLowerCase().includes(busqueda.toLowerCase())
    const coincideMod = filtroModalidad === 'TODOS' || t.modalidad === filtroModalidad
    return coincideNombre && coincideMod
  })

  const precioLataGlobal = Number(config?.precio_lata_global || 0).toFixed(2)
  const precioJornalGlobal = Number(config?.precio_jornal_global || 0).toFixed(2)

  return (
    <div className="mx-auto w-full max-w-4xl min-w-0 space-y-5">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-stone-800">Personal de Finca</h2>
          <p className="text-sm text-stone-500">
            Administra trabajadores por avance (latas), jornal o mensual.
          </p>
        </div>
        <button
          onClick={abrirNuevo}
          className="inline-flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-4 py-2.5 rounded-xl transition cursor-pointer shadow-xs"
        >
          <UserPlus className="w-4 h-4" />
          Nuevo trabajador
        </button>
      </div>

      {/* Buscador y Filtros */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar trabajador por nombre..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 shadow-xs"
          />
        </div>
        <select
          value={filtroModalidad}
          onChange={(e) => setFiltroModalidad(e.target.value)}
          className="w-full rounded-xl border border-stone-200 bg-white px-4 py-2.5 shadow-xs focus:outline-none focus:ring-2 focus:ring-emerald-600 sm:w-auto"
        >
          <option value="TODOS">Todas las modalidades</option>
          <option value="AVANCE">Por Avance (Latas)</option>
          <option value="JORNAL">Por Jornal</option>
          <option value="MENSUAL">Mensual</option>
        </select>
      </div>

      {/* Lista de Trabajadores */}
      {cargando ? (
        <p className="text-center text-stone-500 py-8">Cargando personal...</p>
      ) : filtrados.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-stone-500 text-sm">
          No hay trabajadores registrados con ese filtro.
        </div>
      ) : (
        <div className="space-y-3">
          {filtrados.map((t) => (
            <div
              key={t.id}
              className={`flex flex-col justify-between gap-3 rounded-2xl border bg-white p-3 shadow-xs transition md:flex-row md:items-center sm:gap-4 sm:p-4 ${
                t.activo
                  ? 'border-stone-200'
                  : 'border-stone-200 opacity-60 bg-stone-50'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-bold text-stone-800 text-base truncate">
                    {t.nombre}
                  </h4>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                      t.modalidad === 'AVANCE'
                        ? 'bg-amber-100 text-amber-800'
                        : t.modalidad === 'JORNAL'
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}
                  >
                    {t.modalidad}
                  </span>
                  {!t.activo && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-stone-200 text-stone-600">
                      Inactivo
                    </span>
                  )}
                </div>

                <p className="text-sm text-stone-600 mt-1">
                  {t.modalidad === 'AVANCE' &&
                    (t.precio_lata_personalizado != null ? (
                      <span className="text-emerald-700 font-semibold">
                        S/ {Number(t.precio_lata_personalizado).toFixed(2)} / lata
                        (personalizado)
                      </span>
                    ) : (
                      <span>S/ {precioLataGlobal} / lata (global)</span>
                    ))}
                  {t.modalidad === 'JORNAL' &&
                    (t.pago_personalizado != null ? (
                      <span className="text-emerald-700 font-semibold">
                        S/ {Number(t.pago_personalizado).toFixed(2)} / día
                        (personalizado)
                      </span>
                    ) : (
                      <span>S/ {precioJornalGlobal} / día (global)</span>
                    ))}
                  {t.modalidad === 'MENSUAL' && (
                    <span className="text-emerald-700 font-semibold">
                      S/ {Number(t.pago_personalizado || 0).toFixed(2)} / mes (fijo)
                    </span>
                  )}
                </p>

                {t.telefono && (
                  <p className="text-xs text-stone-400 mt-0.5 inline-flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {t.telefono}
                  </p>
                )}
              </div>

              <div className="flex w-full shrink-0 items-center justify-end gap-2 md:w-auto">
                <button
                  onClick={() => abrirEditar(t)}
                  title="Editar trabajador"
                  className="p-2.5 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 text-stone-600 transition cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setTrabajadorAEliminar(t)}
                  title="Eliminar trabajador"
                  className="p-2.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL CENTRADO CREAR / EDITAR */}
      {mostrarModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMostrarModal(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-xl border border-stone-200 w-full max-w-lg p-6 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-stone-800">
                {form.id ? 'Editar trabajador' : 'Registrar trabajador'}
              </h3>
              <button
                type="button"
                onClick={() => setMostrarModal(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-600 hover:bg-stone-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGuardar} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    Nombre completo *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Juan Pérez"
                    value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    Teléfono (opcional)
                  </label>
                  <input
                    type="tel"
                    placeholder="Ej. 987654321"
                    value={form.telefono}
                    onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    Modalidad de pago *
                  </label>
                  <select
                    value={form.modalidad}
                    onChange={(e) => setForm({ ...form, modalidad: e.target.value })}
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="AVANCE">Por avance (Latas de café)</option>
                    <option value="JORNAL">Por jornal (Diario / Semanal)</option>
                    <option value="MENSUAL">Mensual (Pago fijo)</option>
                  </select>
                </div>

                {form.modalidad === 'AVANCE' ? (
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">
                      Precio personalizado (opcional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={`Vacío = global (S/ ${precioLataGlobal})`}
                      value={form.precio_lata_personalizado}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          precio_lata_personalizado: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">
                      {form.modalidad === 'MENSUAL'
                        ? 'Pago mensual acordado (S/) *'
                        : 'Pago diario personalizado'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required={form.modalidad === 'MENSUAL'}
                      placeholder={
                        form.modalidad === 'MENSUAL'
                          ? 'Ej. 1200.00'
                          : `Vacío = global (S/ ${precioJornalGlobal})`
                      }
                      value={form.pago_personalizado}
                      onChange={(e) =>
                        setForm({ ...form, pago_personalizado: e.target.value })
                      }
                      className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                )}
              </div>

              <div className="pt-2">
                <label className="inline-flex items-center gap-2 text-sm text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.activo}
                    onChange={(e) => setForm({ ...form, activo: e.target.checked })}
                    className="w-4 h-4 accent-emerald-700 rounded"
                  />
                  Trabajador activo en campaña
                </label>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setMostrarModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 text-stone-600 font-medium text-sm hover:bg-stone-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm cursor-pointer disabled:opacity-60"
                >
                  {guardando
                    ? 'Guardando...'
                    : form.id
                    ? 'Guardar cambios'
                    : 'Registrar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {trabajadorAEliminar && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
          onClick={() => !eliminando && setTrabajadorAEliminar(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="eliminar-trabajador-titulo"
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <h3
              id="eliminar-trabajador-titulo"
              className="text-lg font-bold text-stone-800"
            >
              Eliminar trabajador
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              ¿Eliminar permanentemente a{' '}
              <strong className="text-stone-800">
                “{trabajadorAEliminar.nombre}”
              </strong>
              ?
            </p>
            <p className="mt-2 text-sm leading-relaxed text-red-700">
              También se borrará su historial de latas y asistencias. Si solo
              quieres ocultarlo sin perder reportes, desactívalo desde Editar
              trabajador.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={eliminando}
                onClick={() => setTrabajadorAEliminar(null)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={eliminando}
                onClick={() => eliminarTrabajador(trabajadorAEliminar)}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                {eliminando ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}