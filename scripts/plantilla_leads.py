"""Genera public/plantillas/plantilla-leads-ml-core.xlsx.

Basada en la plantilla que ya usa el equipo (Leads WhatsApp -> CRM): mismas 14 columnas,
mismo criterio (solo el Número es obligatorio) y 4 columnas extra opcionales al final.
Debe coincidir con LEAD_COLUMNS de src/core/leads.ts.

Uso: python scripts/plantilla_leads.py
"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

NAVY, PEARL, RED, LINE = "13273F", "F6EFE6", "B42318", "D8D2CB"
COLUMNS = [
    ("Número", 20, None),
    ("Nombre", 22, None),
    ("Interés", 12, "Alquiler,Venta"),
    ("Propiedad de interés", 26, None),
    ("Ocupantes", 20, None),
    ("Documentación", 18, None),
    ("Ingresos / actividad", 26, None),
    ("Mascotas", 10, "Sí,No"),
    ("Garantías / aval", 22, None),
    ("Clasificación", 13, "Alta,Media,Baja"),
    ("Origen", 14, "WhatsApp,Facebook,Instagram,Página web,Idealista,Fotocasa,Referido,Llamada,Otro"),
    ("Estado", 18, "Respondido,Sin respuesta,Formulario enviado,Parcial"),
    ("Fecha de contacto", 16, None),
    ("Notas", 34, None),
    ("Email", 24, None),
    ("Zona de interés", 18, None),
    ("Presupuesto máx. (€)", 16, None),
    ("Idioma", 12, "Español,Inglés,Francés,Alemán,Neerlandés,Italiano"),
]
ROWS = 500  # filas preparadas con listas desplegables
HEADER_ROW = 3
thin = Side(style="thin", color=LINE)

wb = Workbook()
ws = wb.active
ws.title = "Leads"
ws.sheet_view.showGridLines = False

last = len(COLUMNS)
ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=last)
ws["A1"] = "ML CORE · Plantilla de importación de leads (WhatsApp → CRM)"
ws["A1"].font = Font(name="Calibri", size=15, bold=True, color=NAVY)
ws.row_dimensions[1].height = 26
ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=last)
ws["A2"] = (
    "Único campo obligatorio: Número (columna A, en rojo). El resto es opcional: llena solo lo que el contacto haya "
    "respondido. Si el número ya existe en el CRM, el lead se actualiza; si no, se crea. Para la siguiente tanda, "
    "descarga de nuevo este formato vacío desde Leads → Descargar plantilla."
)
ws["A2"].font = Font(size=10, italic=True, color="5B5147")
ws["A2"].alignment = Alignment(wrap_text=True, vertical="top")
ws.row_dimensions[2].height = 42

for i, (title, width, _) in enumerate(COLUMNS, start=1):
    c = ws.cell(row=HEADER_ROW, column=i, value=title)
    c.font = Font(bold=True, color="FFFFFF" if i == 1 else PEARL)
    c.fill = PatternFill("solid", fgColor=RED if i == 1 else NAVY)
    c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    c.border = Border(left=thin, right=thin, top=thin, bottom=thin)
    ws.column_dimensions[c.column_letter].width = width
ws.row_dimensions[HEADER_ROW].height = 30
ws.freeze_panes = ws.cell(row=HEADER_ROW + 1, column=2)

for r in range(HEADER_ROW + 1, HEADER_ROW + 1 + ROWS):
    for i in range(1, last + 1):
        cell = ws.cell(row=r, column=i)
        cell.border = Border(bottom=Side(style="thin", color="EEE8E1"))
        cell.alignment = Alignment(vertical="top", wrap_text=i in (4, 7, 14))
        if i == 1:
            cell.number_format = "@"  # texto: conserva el + y los ceros
        if i == 13:
            cell.number_format = "yyyy-mm-dd"
        if i == 17:
            cell.number_format = '#,##0 "€"'

end = HEADER_ROW + ROWS
for i, (title, _, options) in enumerate(COLUMNS, start=1):
    if not options:
        continue
    col = ws.cell(row=HEADER_ROW, column=i).column_letter
    dv = DataValidation(type="list", formula1=f'"{options}"', allow_blank=True, showErrorMessage=False)
    dv.promptTitle, dv.prompt = title, "Elige de la lista o escribe otro valor."
    ws.add_data_validation(dv)
    dv.add(f"{col}{HEADER_ROW + 1}:{col}{end}")

phone = DataValidation(type="textLength", operator="greaterThanOrEqual", formula1="8", allow_blank=False, showErrorMessage=True)
phone.errorTitle, phone.error = "Número", "Escribe el número con prefijo, por ejemplo +34 600 000 000."
phone.promptTitle, phone.prompt = "Obligatorio", "Número de teléfono con prefijo internacional (+34, +44…)."
ws.add_data_validation(phone)
phone.add(f"A{HEADER_ROW + 1}:A{end}")

ins = wb.create_sheet("Instrucciones")
ins.sheet_view.showGridLines = False
ins.column_dimensions["A"].width = 30
ins.column_dimensions["B"].width = 95
ins["A1"] = "Cómo usar esta plantilla"
ins["A1"].font = Font(size=15, bold=True, color=NAVY)
steps = [
    ("1. Un lead por fila", "Cada contacto de WhatsApp (o de otro canal) va en una sola fila de la pestaña Leads."),
    ("2. Único campo obligatorio", "Número, con prefijo internacional (+34, +44, +57…). Es el identificador del lead: si ya existe en el CRM se actualiza, si no se crea uno nuevo. Sin prefijo y con 9 cifras se asume España (+34)."),
    ("3. Todo lo demás es opcional", "Llena solo lo que el contacto haya respondido. Una celda vacía no borra lo que ya haya en el CRM."),
    ("4. Listas desplegables", "Interés, Mascotas, Clasificación, Origen, Estado e Idioma tienen opciones para mantener los datos consistentes; también puedes escribir otro valor. «Arriendo» se entiende como Alquiler."),
    ("5. Fechas y presupuesto", "Fecha de contacto en formato AAAA-MM-DD o DD/MM/AAAA. Presupuesto solo con números (euros)."),
    ("6. Cargar al CRM", "ML CORE → Leads → Importar Excel. Verás una vista previa (nuevos, actualizados y filas con error) antes de confirmar."),
    ("7. Reutilizar el formato", "Para la siguiente tanda: ML CORE → Leads → Descargar plantilla (sale vacía), llénala y vuelve a importarla."),
    ("8. Qué hace el CRM al importar", "Crea la tarea «Primera respuesta» para cada lead nuevo y lo asigna al agente de su zona (o al que menos carga tenga)."),
    ("Privacidad", "Son datos personales: guarda el archivo solo el tiempo necesario y no lo compartas fuera del equipo."),
]
for n, (a, b) in enumerate(steps, start=3):
    ins.cell(row=n, column=1, value=a).font = Font(bold=True, color=NAVY)
    cell = ins.cell(row=n, column=2, value=b)
    cell.alignment = Alignment(wrap_text=True, vertical="top")
    ins.cell(row=n, column=1).alignment = Alignment(vertical="top")
    ins.row_dimensions[n].height = 34

out = Path(__file__).resolve().parent.parent / "public" / "plantillas" / "plantilla-leads-ml-core.xlsx"
out.parent.mkdir(parents=True, exist_ok=True)
wb.save(out)
print(out)
