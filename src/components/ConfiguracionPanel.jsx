import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { Save, CheckCircle2 } from 'lucide-react'

export default function ConfiguracionPanel({ config, onUpdated }) {
  const [precioLata, setPrecioLata] = useState('')
  const [precioJornal, setPrecioJornal] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState('')

  useEffect(() => {
    if (config) {
      setPrecioLata(config.precio_lata_global)
      setPrecioJornal(config.precio_jornal_global)
    }
  }, [config])

  async function handleGuardar(e) {
    e.preventDefault()
    setGuardando(true)
    setMensaje('')

    const { data, error } = await supabase
      .from('configuracion')
      .update({
        precio_lata_global: Number(precioLata),
        precio_jornal_global: Number(precioJornal),
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)
      .select()
      .single()

    setGuardando(false)
    if (error) {
      alert('Error al guardar precios: ' + error.message)
      return
    }
    onUpdated(data)
    setMensaje('Precios globales actualizados correctamente.')
    setTimeout(() => setMensaje(''), 3000)
  }

  return (
    <div className="mx-auto w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="text-xl font-bold text-stone-800 mb-1">Precios de Campaña</h2>
      <p className="text-sm text-stone-500 mb-6">
        Estos precios se aplican a todos los trabajadores, salvo a quienes tengan un precio personalizado.
      </p>

      <form onSubmit={handleGuardar} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">
            Precio global por lata de café (S/)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            required
            value={precioLata}
            onChange={(e) => setPrecioLata(e.target.value)}
            className="w-full rounded-xl border border-stone-300 px-4 py-2.5 text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">
            Precio global por jornal / día (S/)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            required
            value={precioJornal}
            onChange={(e) => setPrecioJornal(e.target.value)}
            className="w-full rounded-xl border border-stone-300 px-4 py-2.5 text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        {mensaje && (
          <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{mensaje}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={guardando}
          className="w-full flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-3 rounded-xl transition cursor-pointer disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {guardando ? 'Guardando...' : 'Guardar precios globales'}
        </button>
      </form>
    </div>
  )
}