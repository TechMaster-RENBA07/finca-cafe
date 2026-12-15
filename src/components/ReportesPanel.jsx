import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { FileDown, User, Search } from 'lucide-react'

const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

function obtenerRangoMesActual() {
  const hoy = new Date()
  const y = hoy.getFullYear()
  const m = String(hoy.getMonth() + 1).padStart(2, '0')
  const d = String(hoy.getDate()).padStart(2, '0')
  return {
    inicio: `${y}-${m}-01`,
    fin: `${y}-${m}-${d}`,
  }
}

function listarFechasEnRango(inicioStr, finStr) {
  const fechas = []
  const actual = new Date(`${inicioStr}T12:00:00`)
  const fin = new Date(`${finStr}T12:00:00`)

  while (actual <= fin) {
    const y = actual.getFullYear()
    const m = String(actual.getMonth() + 1).padStart(2, '0')
    const d = String(actual.getDate()).padStart(2, '0')
    fechas.push({
      iso: `${y}-${m}-${d}`,
      diaSemanaIndex: actual.getDay(), // 0 = Domingo, 1..6 = Lun..Sáb
      etiqueta: `${DIAS_SEMANA[actual.getDay()]} ${d}/${m}/${y}`,
    })
    actual.setDate(actual.getDate() + 1)
  }
  return fechas
}

function calcularPagoMensualEnRango(sueldoMensual, inicioStr, finStr) {
  const actual = new Date(`${inicioStr}T12:00:00`)
  const fin = new Date(`${finStr}T12:00:00`)
  let total = 0

  while (actual <= fin) {
    const diasDelMes = new Date(
      actual.getFullYear(),
      actual.getMonth() + 1,
      0
    ).getDate()
    total += sueldoMensual / diasDelMes
    actual.setDate(actual.getDate() + 1)
  }

  return total
}

function obtenerMarcaTiempo() {
  return new Date().toLocaleString('es-PE', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

export default function ReportesPanel() {
  const rangoInicial = obtenerRangoMesActual()
  const [trabajadores, setTrabajadores] = useState([])
  const [trabajadorId, setTrabajadorId] = useState('')
  const [fechaInicio, setFechaInicio] = useState(rangoInicial.inicio)
  const [fechaFin, setFechaFin] = useState(rangoInicial.fin)
  const [rangoConsultado, setRangoConsultado] = useState({
    inicio: rangoInicial.inicio,
    fin: rangoInicial.fin,
  })
  const [filas, setFilas] = useState([])
  const [filasGenerales, setFilasGenerales] = useState([])
  const [cargando, setCargando] = useState(false)
  const [consultado, setConsultado] = useState(false)
  const [consultadoGeneral, setConsultadoGeneral] = useState(false)
  const [modoReporte, setModoReporte] = useState('PERSONAL')

  useEffect(() => {
    cargarTrabajadores()
  }, [])

  async function cargarTrabajadores() {
    const { data } = await supabase
      .from('trabajadores')
      .select('*')
      .order('nombre', { ascending: true })
    if (data && data.length > 0) {
      setTrabajadores(data)
      setTrabajadorId(String(data[0].id))
    }
  }

  const trabajadorActual = trabajadores.find((t) => String(t.id) === trabajadorId)

  async function generarVistaPrevia(e) {
    if (e) e.preventDefault()
    if (!trabajadorActual) return
    if (fechaInicio > fechaFin) {
      alert('La fecha inicial no puede ser posterior a la fecha final.')
      return
    }

    setCargando(true)
    setConsultado(false)
    setFilas([])

    const [resAvance, resAsist] = await Promise.all([
      supabase
        .from('registros_avance')
        .select('*')
        .eq('trabajador_id', trabajadorActual.id)
        .gte('fecha', fechaInicio)
        .lte('fecha', fechaFin),
      supabase
        .from('asistencias_jornal')
        .select('*')
        .eq('trabajador_id', trabajadorActual.id)
        .gte('fecha', fechaInicio)
        .lte('fecha', fechaFin),
    ])

    if (resAvance.error || resAsist.error) {
      alert('Error al consultar registros.')
      setCargando(false)
      return
    }

    // Agrupar avances por fecha
    const avancePorFecha = {}
    ;(resAvance.data || []).forEach((r) => {
      if (!avancePorFecha[r.fecha]) {
        avancePorFecha[r.fecha] = {
          latas: 0,
          entregas: 0,
          subtotal: 0,
          precioRef: Number(r.precio_unitario_aplicado),
        }
      }
      avancePorFecha[r.fecha].latas += Number(r.cantidad_latas)
      avancePorFecha[r.fecha].entregas += 1
      avancePorFecha[r.fecha].subtotal +=
        Number(r.cantidad_latas) * Number(r.precio_unitario_aplicado)
    })

    // Mapear asistencias por fecha
    const asistPorFecha = {}
    ;(resAsist.data || []).forEach((a) => {
      asistPorFecha[a.fecha] = a
    })

    const calendario = listarFechasEnRango(fechaInicio, fechaFin)
    const esAvance = trabajadorActual.modalidad === 'AVANCE'

    const resultado = calendario.map((dia) => {
      const esDomingo = dia.diaSemanaIndex === 0
      const av = avancePorFecha[dia.iso]
      const as = asistPorFecha[dia.iso]

      const marcoFalto = as?.observacion === 'FALTO'
      const marcoAsistio = as && as.observacion !== 'FALTO'
      const tuvoLatas = av && av.latas > 0

      if (esAvance) {
        if (tuvoLatas) {
          return {
            fecha: dia.iso,
            etiqueta: dia.etiqueta,
            tipo: 'TRABAJADO',
            estadoTexto: esDomingo ? 'Trabajó (Domingo)' : 'Asistió',
            entregas: av.entregas,
            latas: av.latas,
            precioRef: av.precioRef,
            subtotal: av.subtotal,
          }
        }
        if (esDomingo) {
          return {
            fecha: dia.iso,
            etiqueta: dia.etiqueta,
            tipo: 'DOMINGO',
            estadoTexto: 'Domingo (No laborable)',
            entregas: 0,
            latas: 0,
            precioRef: 0,
            subtotal: 0,
          }
        }
        if (marcoAsistio && !marcoFalto) {
          return {
            fecha: dia.iso,
            etiqueta: dia.etiqueta,
            tipo: 'TRABAJADO',
            estadoTexto: 'Asistió (0 latas)',
            entregas: 0,
            latas: 0,
            precioRef: 0,
            subtotal: 0,
          }
        }
        return {
          fecha: dia.iso,
          etiqueta: dia.etiqueta,
          tipo: 'FALTO',
          estadoTexto: 'Faltó',
          entregas: 0,
          latas: 0,
          precioRef: 0,
          subtotal: 0,
        }
      } else {
        // JORNAL o MENSUAL
        if (marcoAsistio) {
          return {
            fecha: dia.iso,
            etiqueta: dia.etiqueta,
            tipo: 'TRABAJADO',
            estadoTexto: esDomingo ? 'Asistió (Domingo)' : 'Asistió',
            valorDia: Number(as.valor_dia || 0),
          }
        }
        if (esDomingo) {
          return {
            fecha: dia.iso,
            etiqueta: dia.etiqueta,
            tipo: 'DOMINGO',
            estadoTexto: 'Domingo (No laborable)',
            valorDia: 0,
          }
        }
        return {
          fecha: dia.iso,
          etiqueta: dia.etiqueta,
          tipo: 'FALTO',
          estadoTexto: 'Faltó',
          valorDia: 0,
        }
      }
    })

    setFilas(resultado)
    setRangoConsultado({ inicio: fechaInicio, fin: fechaFin })
    setConsultado(true)
    setCargando(false)
  }

  async function generarReporteGeneral(e) {
    if (e) e.preventDefault()
    if (trabajadores.length === 0) return
    if (fechaInicio > fechaFin) {
      alert('La fecha inicial no puede ser posterior a la fecha final.')
      return
    }

    setCargando(true)
    setConsultadoGeneral(false)
    setFilasGenerales([])

    const [resAvance, resAsist] = await Promise.all([
      supabase
        .from('registros_avance')
        .select('trabajador_id, fecha, cantidad_latas, precio_unitario_aplicado')
        .gte('fecha', fechaInicio)
        .lte('fecha', fechaFin),
      supabase
        .from('asistencias_jornal')
        .select('trabajador_id, fecha, valor_dia, observacion')
        .gte('fecha', fechaInicio)
        .lte('fecha', fechaFin),
    ])

    if (resAvance.error || resAsist.error) {
      alert(
        'Error al consultar el reporte general: ' +
          (resAvance.error?.message || resAsist.error?.message)
      )
      setCargando(false)
      return
    }

    const avancePorTrabajadorFecha = new Map()
    ;(resAvance.data || []).forEach((registro) => {
      const llave = `${registro.trabajador_id}|${registro.fecha}`
      const avance = avancePorTrabajadorFecha.get(llave) || {
        latas: 0,
        pago: 0,
      }
      const latas = Number(registro.cantidad_latas || 0)
      avance.latas += latas
      avance.pago += latas * Number(registro.precio_unitario_aplicado || 0)
      avancePorTrabajadorFecha.set(llave, avance)
    })

    const asistenciaPorTrabajadorFecha = new Map(
      (resAsist.data || []).map((asistencia) => [
        `${asistencia.trabajador_id}|${asistencia.fecha}`,
        asistencia,
      ])
    )
    const calendario = listarFechasEnRango(fechaInicio, fechaFin)

    const resultado = trabajadores.map((trabajador) => {
      let diasTrabajados = 0
      let diasFaltados = 0
      let totalLatas = 0
      let pagoAvance = 0
      let pagoJornal = 0

      calendario.forEach((dia) => {
        const llave = `${trabajador.id}|${dia.iso}`
        const avance = avancePorTrabajadorFecha.get(llave)
        const asistencia = asistenciaPorTrabajadorFecha.get(llave)

        if (trabajador.modalidad === 'AVANCE') {
          if (avance && avance.latas > 0) {
            diasTrabajados += 1
            totalLatas += avance.latas
            pagoAvance += avance.pago
          } else if (dia.diaSemanaIndex !== 0) {
            if (asistencia && asistencia.observacion !== 'FALTO') {
              diasTrabajados += 1
            } else {
              diasFaltados += 1
            }
          }
          return
        }

        if (asistencia && asistencia.observacion !== 'FALTO') {
          diasTrabajados += 1
          if (trabajador.modalidad === 'JORNAL') {
            pagoJornal += Number(asistencia.valor_dia || 0)
          }
        } else if (dia.diaSemanaIndex !== 0) {
          diasFaltados += 1
        }
      })

      const totalPagar =
        trabajador.modalidad === 'AVANCE'
          ? pagoAvance
          : trabajador.modalidad === 'MENSUAL'
          ? calcularPagoMensualEnRango(
              Number(trabajador.pago_personalizado || 0),
              fechaInicio,
              fechaFin
            )
          : pagoJornal

      return {
        id: trabajador.id,
        nombre: trabajador.nombre,
        modalidad: trabajador.modalidad,
        activo: trabajador.activo,
        diasTrabajados,
        diasFaltados,
        totalLatas,
        totalPagar,
      }
    })

    setFilasGenerales(resultado)
    setRangoConsultado({ inicio: fechaInicio, fin: fechaFin })
    setConsultadoGeneral(true)
    setCargando(false)
  }

  const diasTrabajados = filas.filter((f) => f.tipo === 'TRABAJADO').length
  const diasFaltados = filas.filter((f) => f.tipo === 'FALTO').length

  const totalLatas =
    trabajadorActual?.modalidad === 'AVANCE'
      ? filas.reduce((acc, f) => acc + (f.latas || 0), 0)
      : 0

  const totalPagar =
    trabajadorActual?.modalidad === 'AVANCE'
      ? filas.reduce((acc, f) => acc + (f.subtotal || 0), 0)
      : trabajadorActual?.modalidad === 'MENSUAL'
      ? calcularPagoMensualEnRango(
          Number(trabajadorActual.pago_personalizado || 0),
          rangoConsultado.inicio,
          rangoConsultado.fin
        )
      : filas.reduce((acc, f) => acc + (f.valorDia || 0), 0)

  const totalDiasGenerales = filasGenerales.reduce(
    (acc, fila) => acc + fila.diasTrabajados,
    0
  )
  const totalFaltasGenerales = filasGenerales.reduce(
    (acc, fila) => acc + fila.diasFaltados,
    0
  )
  const totalLatasGenerales = filasGenerales.reduce(
    (acc, fila) => acc + fila.totalLatas,
    0
  )
  const totalPagoGeneral = filasGenerales.reduce(
    (acc, fila) => acc + fila.totalPagar,
    0
  )

  function descargarPDF() {
    if (!trabajadorActual) return

    const descargadoEn = obtenerMarcaTiempo()
    const doc = new jsPDF()
    const esAvance = trabajadorActual.modalidad === 'AVANCE'

    doc.setFontSize(18)
    doc.setTextColor(6, 78, 59)
    doc.text('Finca Café-FAM.NEIRA - Reporte de Trabajador', 14, 20)

    doc.setFontSize(10)
    doc.setTextColor(70)
    doc.text(`Trabajador: ${trabajadorActual.nombre}`, 14, 30)
    doc.text(`Modalidad: ${trabajadorActual.modalidad}`, 14, 36)
    doc.text(
      `Periodo: ${rangoConsultado.inicio} al ${rangoConsultado.fin}`,
      14,
      42
    )
    doc.text(
      `Días trabajados: ${diasTrabajados}   |   Faltas (Lun-Sáb): ${diasFaltados}`,
      14,
      48
    )
    doc.text(`Descargado: ${descargadoEn}`, 14, 54)

    const estilosFilaRoja = (data) => {
      if (data.section === 'body') {
        const fila = filas[data.row.index]
        if (fila && (fila.tipo === 'FALTO' || fila.tipo === 'DOMINGO')) {
          data.cell.styles.textColor = [185, 28, 28]
          data.cell.styles.fillColor = [254, 242, 242]
          data.cell.styles.fontStyle = 'bold'
        }
      }
    }

    if (esAvance) {
      autoTable(doc, {
        startY: 60,
        head: [['Fecha', 'Estado', 'Latas', 'Precio / Lata', 'Subtotal (S/)']],
        body: filas.map((f) => [
          f.etiqueta,
          f.estadoTexto,
          f.tipo === 'TRABAJADO' ? `${f.latas}` : '-',
          f.tipo === 'TRABAJADO' && f.latas > 0 ? `S/ ${f.precioRef.toFixed(2)}` : '-',
          f.tipo === 'TRABAJADO' ? `S/ ${f.subtotal.toFixed(2)}` : '-',
        ]),
        foot: [
          [
            'TOTAL',
            `${diasTrabajados} días / ${diasFaltados} faltas`,
            `${totalLatas} latas`,
            '',
            `S/ ${totalPagar.toFixed(2)}`,
          ],
        ],
        headStyles: { fillColor: [6, 95, 70] },
        footStyles: {
          fillColor: [245, 245, 244],
          textColor: [28, 25, 23],
          fontStyle: 'bold',
        },
        didParseCell: estilosFilaRoja,
      })
    } else {
      autoTable(doc, {
        startY: 60,
        head: [['Fecha', 'Estado', 'Pago del día (S/)']],
        body: filas.map((f) => [
          f.etiqueta,
          f.estadoTexto,
          f.tipo !== 'TRABAJADO'
            ? '-'
            : trabajadorActual.modalidad === 'MENSUAL'
            ? 'Incluido en mensual'
            : `S/ ${f.valorDia.toFixed(2)}`,
        ]),
        foot: [
          [
            'TOTAL A PAGAR',
            `${diasTrabajados} días / ${diasFaltados} faltas`,
            `S/ ${totalPagar.toFixed(2)}`,
          ],
        ],
        headStyles: { fillColor: [6, 95, 70] },
        footStyles: {
          fillColor: [245, 245, 244],
          textColor: [28, 25, 23],
          fontStyle: 'bold',
        },
        didParseCell: estilosFilaRoja,
      })
    }

    const nombreArchivo = `reporte_${trabajadorActual.nombre
      .toLowerCase()
      .replace(/\s+/g, '_')}_${rangoConsultado.inicio}_a_${rangoConsultado.fin}.pdf`

    doc.save(nombreArchivo)
  }

  function descargarPDFGeneral() {
    if (filasGenerales.length === 0) return

    const descargadoEn = obtenerMarcaTiempo()
    const doc = new jsPDF({ orientation: 'landscape' })
    doc.setFontSize(18)
    doc.setTextColor(6, 78, 59)
    doc.text('Finca Café-FAM.NEIRA - Reporte General', 14, 18)

    doc.setFontSize(10)
    doc.setTextColor(70)
    doc.text(
      `Periodo: ${rangoConsultado.inicio} al ${rangoConsultado.fin}`,
      14,
      26
    )
    doc.text(`Descargado: ${descargadoEn}`, 14, 32)
    doc.text(
      `Días trabajados: ${totalDiasGenerales}   |   Faltas: ${totalFaltasGenerales}   |   Latas: ${totalLatasGenerales}   |   Total a pagar: S/ ${totalPagoGeneral.toFixed(2)}`,
      14,
      38
    )
    doc.text(
      'Pagos mensuales prorrateados por días calendario del rango.',
      14,
      44
    )

    autoTable(doc, {
      startY: 50,
      head: [
        [
          'Trabajador',
          'Modalidad',
          'Estado',
          'Días trabajados',
          'Faltas',
          'Latas',
          'A pagar (S/)',
        ],
      ],
      body: filasGenerales.map((fila) => [
        fila.nombre,
        fila.modalidad,
        fila.activo ? 'Activo' : 'Inactivo',
        String(fila.diasTrabajados),
        String(fila.diasFaltados),
        String(fila.totalLatas),
        `S/ ${fila.totalPagar.toFixed(2)}`,
      ]),
      foot: [
        [
          `TOTAL (${filasGenerales.length} trabajadores)`,
          '',
          '',
          String(totalDiasGenerales),
          String(totalFaltasGenerales),
          String(totalLatasGenerales),
          `S/ ${totalPagoGeneral.toFixed(2)}`,
        ],
      ],
      margin: { left: 14, right: 14 },
      tableWidth: 269,
      styles: {
        fontSize: 8,
        cellPadding: 2.5,
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: { fillColor: [6, 95, 70] },
      footStyles: {
        fillColor: [245, 245, 244],
        textColor: [28, 25, 23],
        fontStyle: 'bold',
      },
      didParseCell(data) {
        if (
          (data.section === 'head' || data.section === 'foot') &&
          data.column.index >= 3
        ) {
          data.cell.styles.halign = 'right'
        }
      },
      columnStyles: {
        0: { cellWidth: 62 },
        1: { cellWidth: 33 },
        2: { cellWidth: 26 },
        3: { cellWidth: 44, halign: 'right' },
        4: { cellWidth: 28, halign: 'right' },
        5: { cellWidth: 26, halign: 'right' },
        6: { cellWidth: 50, halign: 'right' },
      },
    })

    doc.save(
      `reporte_general_${rangoConsultado.inicio}_a_${rangoConsultado.fin}.pdf`
    )
  }

  return (
    <div className="mx-auto w-full max-w-4xl min-w-0 space-y-6">
      <div>
        <h2 className="text-xl font-bold text-stone-800">Reportes y Pagos</h2>
        <p className="text-sm text-stone-500">
          Consulta reportes individuales o el resumen general por rango de fechas.
        </p>
      </div>

      <div className="flex w-full rounded-xl bg-stone-200 p-1 sm:inline-flex sm:w-auto">
        <button
          type="button"
          onClick={() => setModoReporte('PERSONAL')}
          className={`min-w-0 flex-1 rounded-lg px-2 py-2 text-xs font-semibold transition sm:flex-none sm:px-4 sm:text-sm ${
            modoReporte === 'PERSONAL'
              ? 'bg-white text-emerald-800 shadow-xs'
              : 'text-stone-600 hover:text-stone-800'
          }`}
        >
          Por trabajador
        </button>
        <button
          type="button"
          onClick={() => setModoReporte('GENERAL')}
          className={`min-w-0 flex-1 rounded-lg px-2 py-2 text-xs font-semibold transition sm:flex-none sm:px-4 sm:text-sm ${
            modoReporte === 'GENERAL'
              ? 'bg-white text-emerald-800 shadow-xs'
              : 'text-stone-600 hover:text-stone-800'
          }`}
        >
          Reporte general
        </button>
      </div>

      {/* Filtros */}
      <form
        onSubmit={
          modoReporte === 'PERSONAL'
            ? generarVistaPrevia
            : generarReporteGeneral
        }
        className="grid grid-cols-1 items-end gap-4 rounded-2xl border border-stone-200 bg-white p-3 shadow-xs md:grid-cols-4 sm:p-5"
      >
        {modoReporte === 'PERSONAL' && (
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-stone-500 mb-1">
              Trabajador
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <select
                value={trabajadorId}
                onChange={(e) => setTrabajadorId(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {trabajadores.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} ({t.modalidad})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className={modoReporte === 'GENERAL' ? 'md:col-span-2' : ''}>
          <label className="block text-xs font-medium text-stone-500 mb-1">
            Desde
          </label>
          <input
            type="date"
            value={fechaInicio}
            onChange={(e) => setFechaInicio(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className={modoReporte === 'GENERAL' ? 'md:col-span-2' : ''}>
          <label className="block text-xs font-medium text-stone-500 mb-1">
            Hasta
          </label>
          <input
            type="date"
            value={fechaFin}
            onChange={(e) => setFechaFin(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="flex flex-col justify-end gap-3 md:col-span-4 md:flex-row md:flex-wrap">
          <button
            type="submit"
            disabled={
              cargando ||
              (modoReporte === 'PERSONAL' && !trabajadorId) ||
              (modoReporte === 'GENERAL' && trabajadores.length === 0)
            }
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50 sm:w-auto"
          >
            <Search className="w-4 h-4" />
            {cargando
              ? 'Consultando...'
              : modoReporte === 'PERSONAL'
              ? 'Ver reporte'
              : 'Ver reporte general'}
          </button>

          {modoReporte === 'PERSONAL' && consultado && filas.length > 0 && (
            <button
              type="button"
              onClick={descargarPDF}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 font-semibold text-white transition hover:bg-slate-800 sm:w-auto"
            >
              <FileDown className="w-4 h-4" />
              Descargar PDF
            </button>
          )}

          {modoReporte === 'GENERAL' &&
            consultadoGeneral &&
            filasGenerales.length > 0 && (
              <button
                type="button"
                onClick={descargarPDFGeneral}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 font-semibold text-white transition hover:bg-slate-800 sm:w-auto"
              >
                <FileDown className="w-4 h-4" />
                Descargar PDF general
              </button>
            )}
        </div>
      </form>

      {/* Resultados */}
      {modoReporte === 'PERSONAL' &&
        consultado &&
        !cargando &&
        trabajadorActual && (
        <div className="space-y-4">
          <p className="text-xs text-stone-500">
            Periodo: {rangoConsultado.inicio} al {rangoConsultado.fin}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-stone-200 p-4">
              <p className="text-xs text-stone-500">Días trabajados</p>
              <p className="text-2xl font-bold text-stone-800">{diasTrabajados}</p>
            </div>
            <div className="bg-white rounded-2xl border border-red-200 p-4">
              <p className="text-xs text-red-600">Faltas (Lun–Sáb)</p>
              <p className="text-2xl font-bold text-red-600">{diasFaltados}</p>
            </div>
            {trabajadorActual.modalidad === 'AVANCE' && (
              <div className="bg-white rounded-2xl border border-stone-200 p-4">
                <p className="text-xs text-stone-500">Total Latas</p>
                <p className="text-2xl font-bold text-amber-700">{totalLatas}</p>
              </div>
            )}
            <div className="bg-white rounded-2xl border border-stone-200 p-4">
              <p className="text-xs text-stone-500">Total a Pagar</p>
              <p className="text-2xl font-bold text-emerald-700">
                S/ {totalPagar.toFixed(2)}
              </p>
            </div>
          </div>

          {/* Tabla detalle */}
          <div className="max-h-[65vh] min-w-0 overflow-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
            <table className="w-full min-w-[560px] text-sm text-left">
              <thead className="sticky top-0 z-10 border-b border-stone-200 bg-stone-50 text-stone-600">
                {trabajadorActual.modalidad === 'AVANCE' ? (
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Latas</th>
                    <th className="px-4 py-3">Tarifa</th>
                    <th className="px-4 py-3 text-right">Subtotal</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Valor Día</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filas.map((f) => {
                  const esRojo = f.tipo === 'FALTO' || f.tipo === 'DOMINGO'
                  return trabajadorActual.modalidad === 'AVANCE' ? (
                    <tr
                      key={f.fecha}
                      className={esRojo ? 'bg-red-50/70 text-red-700 font-semibold' : ''}
                    >
                      <td className="px-4 py-3 font-medium">{f.etiqueta}</td>
                      <td className="px-4 py-3">{f.estadoTexto}</td>
                      <td className="px-4 py-3 font-bold">
                        {f.tipo === 'TRABAJADO' ? f.latas : '-'}
                      </td>
                      <td className="px-4 py-3">
                        {f.tipo === 'TRABAJADO' && f.latas > 0
                          ? `S/ ${f.precioRef.toFixed(2)}`
                          : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {f.tipo === 'TRABAJADO' ? `S/ ${f.subtotal.toFixed(2)}` : '-'}
                      </td>
                    </tr>
                  ) : (
                    <tr
                      key={f.fecha}
                      className={esRojo ? 'bg-red-50/70 text-red-700 font-semibold' : ''}
                    >
                      <td className="px-4 py-3 font-medium">{f.etiqueta}</td>
                      <td className="px-4 py-3">{f.estadoTexto}</td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {f.tipo !== 'TRABAJADO'
                          ? '-'
                          : trabajadorActual.modalidad === 'MENSUAL'
                          ? 'Mensual'
                          : `S/ ${f.valorDia.toFixed(2)}`}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modoReporte === 'GENERAL' && consultadoGeneral && !cargando && (
        <section className="space-y-4">
          <div>
            <h3 className="text-lg font-bold text-stone-800">
              Resumen general de trabajadores
            </h3>
            <p className="text-sm text-stone-500">
              Periodo: {rangoConsultado.inicio} al {rangoConsultado.fin}. El pago
              mensual se prorratea según los días calendario seleccionados en cada
              mes.
            </p>
          </div>

          {filasGenerales.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
              No hay trabajadores para mostrar.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-stone-200 bg-white p-4">
                  <p className="text-xs text-stone-500">Trabajadores</p>
                  <p className="mt-1 text-2xl font-bold text-stone-800">
                    {filasGenerales.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-white p-4">
                  <p className="text-xs text-stone-500">Días trabajados</p>
                  <p className="mt-1 text-2xl font-bold text-stone-800">
                    {totalDiasGenerales}
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-white p-4">
                  <p className="text-xs text-amber-700">Latas recolectadas</p>
                  <p className="mt-1 text-2xl font-bold text-amber-700">
                    {totalLatasGenerales}
                  </p>
                </div>
                <div className="rounded-2xl border border-emerald-200 bg-white p-4">
                  <p className="text-xs text-emerald-700">Total a pagar</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-700">
                    S/ {totalPagoGeneral.toFixed(2)}
                  </p>
                </div>
              </div>

              <div className="max-h-[65vh] min-w-0 overflow-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="sticky top-0 z-10 border-b border-stone-200 bg-stone-50 text-stone-600">
                    <tr>
                      <th className="px-4 py-3">Trabajador</th>
                      <th className="px-4 py-3">Modalidad</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">Días trabajados</th>
                      <th className="px-4 py-3 text-right">Faltas</th>
                      <th className="px-4 py-3 text-right">Latas</th>
                      <th className="px-4 py-3 text-right">A pagar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filasGenerales.map((fila) => (
                      <tr
                        key={fila.id}
                        className={fila.activo ? '' : 'bg-stone-50 text-stone-500'}
                      >
                        <td className="px-4 py-3 font-semibold text-stone-800">
                          {fila.nombre}
                        </td>
                        <td className="px-4 py-3">{fila.modalidad}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-1 text-xs font-semibold ${
                              fila.activo
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-stone-200 text-stone-600'
                            }`}
                          >
                            {fila.activo ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {fila.diasTrabajados}
                        </td>
                        <td className="px-4 py-3 text-right text-red-700">
                          {fila.diasFaltados}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-amber-700">
                          {fila.totalLatas}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">
                          S/ {fila.totalPagar.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="sticky bottom-0 border-t-2 border-stone-200 bg-stone-50 font-bold text-stone-800">
                    <tr>
                      <td className="px-4 py-3" colSpan={3}>
                        TOTAL ({filasGenerales.length} trabajadores)
                      </td>
                      <td className="px-4 py-3 text-right">
                        {totalDiasGenerales}
                      </td>
                      <td className="px-4 py-3 text-right text-red-700">
                        {totalFaltasGenerales}
                      </td>
                      <td className="px-4 py-3 text-right text-amber-700">
                        {totalLatasGenerales}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-700">
                        S/ {totalPagoGeneral.toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  )
}