import { useState, useEffect } from 'react'
import { supabase } from './lib/supabase'
import {
  Coffee,
  Users,
  Settings,
  ClipboardList,
  CalendarCheck,
  FileText,
  LogOut,
} from 'lucide-react'
import ConfiguracionPanel from './components/ConfiguracionPanel'
import TrabajadoresPanel from './components/TrabajadoresPanel'
import RegistroDiarioPanel from './components/RegistroDiarioPanel'
import AsistenciaPanel from './components/AsistenciaPanel'
import ReportesPanel from './components/ReportesPanel'
import LoginPanel from './components/LoginPanel'

function obtenerFechaHoy() {
  const hoy = new Date()
  const y = hoy.getFullYear()
  const m = String(hoy.getMonth() + 1).padStart(2, '0')
  const d = String(hoy.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export default function App() {
  const [session, setSession] = useState(null)
  const [verificandoSesion, setVerificandoSesion] = useState(true)
  const [tab, setTab] = useState('diario')
  const [fecha, setFecha] = useState(obtenerFechaHoy())
  const [config, setConfig] = useState(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setVerificandoSesion(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session) {
      cargarConfig()
    }
  }, [session])

  async function cargarConfig() {
    const { data } = await supabase
      .from('configuracion')
      .select('*')
      .eq('id', 1)
      .single()
    if (data) setConfig(data)
  }

  async function cerrarSesion() {
    await supabase.auth.signOut()
  }

  if (verificandoSesion) {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center text-stone-500">
        Cargando...
      </div>
    )
  }

  if (!session) {
    return <LoginPanel />
  }

  const tabs = [
    { id: 'diario', label: 'Registro Diario', shortLabel: 'Diario', icon: ClipboardList },
    { id: 'asistencia', label: 'Asistencia', shortLabel: 'Asist.', icon: CalendarCheck },
    { id: 'trabajadores', label: 'Personal', shortLabel: 'Personal', icon: Users },
    { id: 'reportes', label: 'Reportes PDF', shortLabel: 'PDF', icon: FileText },
    { id: 'config', label: 'Precios', shortLabel: 'Precios', icon: Settings },
  ]

  return (
    <div className="min-h-screen min-w-0 bg-stone-100 pb-20 md:pb-8">
      {/* Barra superior compacta (sin cortes) */}
      <header className="bg-emerald-900 text-white sticky top-0 z-20 shadow-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-800 flex items-center justify-center">
              <Coffee className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-bold tracking-tight sm:text-base">
                Finca Café- Fundo las Limas
              </span>
              <span className="text-[11px] text-emerald-200/80 hidden sm:block">
                Campaña de cosecha
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            {/* Menú en PC / Tablet */}
            <nav className="hidden md:flex items-center gap-1 bg-emerald-950/40 p-1 rounded-xl">
              {tabs.map((t) => {
                const Icon = t.icon
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition cursor-pointer ${
                      tab === t.id
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-emerald-100 hover:bg-emerald-800/70'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {t.label}
                  </button>
                )
              })}
            </nav>

            {/* Botón Cerrar Sesión siempre visible */}
            <button
              onClick={cerrarSesion}
              title="Cerrar sesión"
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-sm font-medium text-emerald-100 hover:bg-emerald-800 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden lg:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      {/* Contenido */}
      <main className="mx-auto w-full max-w-6xl min-w-0 px-3 py-4 sm:px-4 sm:py-6">
        {tab === 'diario' && (
          <RegistroDiarioPanel
            config={config}
            fecha={fecha}
            onChangeFecha={setFecha}
            onIrAsistencia={() => setTab('asistencia')}
          />
        )}
        {tab === 'asistencia' && (
          <AsistenciaPanel
            config={config}
            fecha={fecha}
            onChangeFecha={setFecha}
          />
        )}
        {tab === 'trabajadores' && <TrabajadoresPanel config={config} />}
        {tab === 'reportes' && <ReportesPanel />}
        {tab === 'config' && (
          <ConfiguracionPanel config={config} onUpdated={setConfig} />
        )}
      </main>

      {/* Barra inferior fija en celular */}
      <nav className="fixed inset-x-0 bottom-0 z-20 flex w-full border-t border-stone-200 bg-white px-1 pt-2 pb-[env(safe-area-inset-bottom)] md:hidden">
        {tabs.map((t) => {
          const Icon = t.icon
          const activo = tab === t.id
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-1 text-[11px] font-medium ${
                activo ? 'text-emerald-700' : 'text-stone-400'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="max-w-full truncate">{t.shortLabel}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}