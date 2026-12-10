// ============================================================================
// CONFIGURACIÓN GENERAL
// ============================================================================
const SHEET_INVITADOS = 'Jóvenes 1ra. IAFCJ Tepic';
const SHEET_RESUMEN = 'Resumen Convivio';
const SHEET_CONFIG = 'Configuración';

// Correo que recibe los avisos. Si lo dejas vacío, se usa el correo de la cuenta dueña del script.
const NOTIFY_EMAIL = '';

// Rangos con nombre (fuente única de verdad, editables desde la hoja "Configuración")
const NR_URL = 'URL_INVITACION';
const NR_PLANTILLA = 'PLANTILLA_MENSAJE';

// Valores iniciales: SOLO se usan para crear la hoja "Configuración" la primera vez.
// Después de eso, edita la URL y el mensaje directamente en la hoja (no aquí).
const DEFAULT_URL = 'https://invitacion-convivio-jovenes.vercel.app/';
const DEFAULT_TEMPLATE = [
  '¡Hola{nombre}! 👋',
  '',
  'Te invitamos con mucha alegría de parte de la Red de Jóvenes 1ra IAFCJ a nuestro *Convivio de Fin de Año* 🎄✨',
  '',
  '📅 *Fecha:* Sábado 12 de Diciembre del 2026',
  '⏰ *Hora:* A partir de las 7:00 PM',
  '📍 *Lugar:* Calle Brillante #14, Col. El Pedregal',
  '🎁 *Aclaración o dudas — Intercambio sorpresa (opcional, no es obligatorio, es solo para quien quiera participar):* Si participas, lleva un *regalo sorpresa de mínimo $100 pesos* y un *regalo de broma*, sin importar el precio. Tú eliges en la invitación si participas o no.',
  '🎉 *Tema:* ¡Navideño!',
  '💵 *Cooperación:* $200 por persona',
  '',
  '🗓️ *Fecha límite de pago:* Viernes 11 de Diciembre (también puedes pagar en efectivo ese viernes en la célula). Esto nos permitirá tener el margen necesario para preparar todo con cariño y ofrecer lo mejor a cada uno de nuestros invitados.',
  '',
  '✨ *Abre tu invitación, confirma tu asistencia y consulta los datos de pago aquí:*',
  '{enlace}',
  '',
  '📌 Esta invitación es personal. Si deseas invitar a un amigo, compárteme sus datos para hacerle llegar su invitación de forma personal.',
  '',
  '¡Esperamos contar contigo para celebrar juntos! 🙌',
].join('\n');

// Columnas de la hoja de invitados (1-based)
const COL = {
  CODIGO: 1,     // A: Country Code
  PAIS: 2,       // B: Country
  TELEFONO: 3,   // C: Phone
  NOMBRE_GUARDADO: 4, // D: Saved Name
  NOMBRE_PUBLICO: 5,  // E: Public Name
  NOMBRE: 6,     // F: Nombre para Saludo (fórmula)
  WHATSAPP: 7,   // G: Teléfono WhatsApp (fórmula)
  ENLACE: 8,     // H: Enlace Invitación WhatsApp (fórmula)
  ENVIO: 9,      // I: Estado Envío
  CONFIRMACION: 10, // J: Confirmación
  PAGO: 11,      // K: Pago ($200)
  URL_WA: 12,    // L: URL de WhatsApp (fórmula auxiliar)
  INTERCAMBIO: 13, // M: Intercambio sorpresa (Pendiente / Participa / No participa)
};

const ESTADO = {
  PENDIENTE: 'Pendiente',
  ENVIADO: 'Enviado',
  CONFIRMADO: 'Confirmado',
  NO_ASISTE: 'No asiste',
  PAGADO: 'Pagado',
  PARTICIPA: 'Participa',
  NO_PARTICIPA: 'No participa',
};

// ============================================================================
// FUNCIONES PURAS DE NORMALIZACIÓN Y BÚSQUEDA
// ============================================================================
const normalizeText = (value) => (value ?? '').toString().trim().toLowerCase();
const cleanDigits = (value) => (value ?? '').toString().replace(/\D/g, '');

const formatPhoneDisplay = (tel) => {
  const digits = cleanDigits(tel);
  if (!digits) return '';
  if (digits.length === 10) {
    return `+52 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 12 && digits.startsWith('52')) {
    return `+52 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return `+${digits}`;
};

const jsonResponse = (payload) =>
  ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);

const buildQuery = (invitado, telefono) => {
  const invitadoOriginal = (invitado ?? '').toString().trim();
  return {
    invitadoOriginal,
    invitadoBusqueda: normalizeText(invitadoOriginal),
    telefonoLimpio: cleanDigits(telefono),
  };
};

const parsePayload = (rawBody) => {
  const data = JSON.parse(rawBody);
  return {
    ...buildQuery(data.invitado, data.telefono),
    accion: data.accion, // "confirmacion" o "pago"
    valor: data.valor,   // "Confirmado", "No asiste" o "Pagado"
  };
};

const rowHasGuestData = (row) =>
  [row[COL.TELEFONO - 1], row[COL.NOMBRE_GUARDADO - 1], row[COL.NOMBRE_PUBLICO - 1]].some((v) => v !== '');

/**
 * Busca la fila del invitado por teléfono (Col G, últimos 10 dígitos)
 * o por Nombre para Saludo (Col F). Devuelve número de fila (1-based) o -1.
 */
const findGuestRowNumber = (rows, { invitadoBusqueda, telefonoLimpio }) => {
  const matchIndex = rows.slice(1).findIndex((row) => {
    const telFila = cleanDigits(row[COL.WHATSAPP - 1]);
    const nomFila = normalizeText(row[COL.NOMBRE - 1]);
    const coincideTel = telefonoLimpio.length >= 10 && telFila.endsWith(telefonoLimpio.slice(-10));
    const coincideNom = invitadoBusqueda !== '' && nomFila === invitadoBusqueda;
    return coincideTel || coincideNom;
  });

  return matchIndex === -1 ? -1 : matchIndex + 2;
};

const readGuestRows = (sheet) => sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), COL.INTERCAMBIO).getValues();

// ============================================================================
// ESTADO "ENVIADO" (COLUMNA I)
// ============================================================================
/**
 * Cambia la Columna I a "Enviado" solo si sigue en "Pendiente" (o vacía).
 * Nunca retrocede un estado ya marcado.
 */
const markAsSent = (sheet, rowNumber) => {
  if (rowNumber < 2) return false;
  const cell = sheet.getRange(rowNumber, COL.ENVIO);
  const current = cell.getValue();
  if (current !== '' && current !== ESTADO.PENDIENTE) return false;
  cell.setValue(ESTADO.ENVIADO);
  return true;
};

// ============================================================================
// 1. WEBHOOK GET: Consulta el estado del invitado (y marca la invitación como recibida)
// ============================================================================
function doGet(e) {
  try {
    const params = e?.parameter || {};
    const query = buildQuery(params.invitado || params.nombre, params.tel || params.telefono);

    if (!query.invitadoBusqueda && !query.telefonoLimpio) {
      return jsonResponse({ status: 'ok', found: false });
    }

    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_INVITADOS);
    const rows = readGuestRows(sheet);
    const rowNumber = findGuestRowNumber(rows, query);

    if (rowNumber === -1) {
      return jsonResponse({ status: 'ok', found: false });
    }

    // Si la persona abrió su enlace personalizado, la invitación ya le llegó → "Enviado"
    markAsSent(sheet, rowNumber);

    const row = rows[rowNumber - 1];
    notifyFirstOpen(rowNumber, (row[COL.NOMBRE - 1] || row[COL.NOMBRE_GUARDADO - 1] || '').toString().trim(), cleanDigits(row[COL.WHATSAPP - 1]));
    return jsonResponse({
      status: 'ok',
      found: true,
      fila: rowNumber,
      invitado: (row[COL.NOMBRE - 1] || row[COL.NOMBRE_GUARDADO - 1] || '').toString().trim(),
      telefono: cleanDigits(row[COL.WHATSAPP - 1]),
      confirmacion: (row[COL.CONFIRMACION - 1] || ESTADO.PENDIENTE).toString().trim(),
      pago: (row[COL.PAGO - 1] || ESTADO.PENDIENTE).toString().trim(),
      intercambio: (row[COL.INTERCAMBIO - 1] || ESTADO.PENDIENTE).toString().trim(),
    });
  } catch (err) {
    return jsonResponse({ status: 'error', mensaje: err.toString() });
  }
}

// ============================================================================
// 2. WEBHOOK POST: Pipeline de confirmaciones y pagos desde index.html
// ============================================================================
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const payload = parsePayload(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_INVITADOS);

    const rows = readGuestRows(sheet);
    const existingRow = findGuestRowNumber(rows, payload);
    const { rowNumber, isNew } = resolveGuestRow(ss, sheet, rows, existingRow, payload);

    if (payload.accion === 'intercambio') ensureSwapColumn(sheet);
    if (rowNumber !== -1) {
      applyGuestAction(sheet, rowNumber, payload);
      notifyGuestAction(payload, rowNumber);
    }

    if (isNew) {
      updateSummaryDashboard(ss);
    }

    SpreadsheetApp.flush();
    return jsonResponse({ status: 'ok', fila: rowNumber, nuevo: isNew });
  } catch (err) {
    return jsonResponse({ status: 'error', mensaje: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// NOTIFICACIONES POR CORREO
// ============================================================================
const getNotifyEmail = () => NOTIFY_EMAIL || Session.getEffectiveUser().getEmail();

const sendNotification = (subject, lines) => {
  try {
    MailApp.sendEmail({
      to: getNotifyEmail(),
      subject: '🎄 Convivio IAFCJ: ' + subject,
      body: lines.concat(['', 'Hora: ' + Utilities.formatDate(new Date(), 'America/Mazatlan', 'dd/MM/yyyy HH:mm')]).join('\n'),
    });
  } catch (err) {
    // Un fallo de correo (cuota o permisos) nunca debe romper la invitación
    console.error('No se pudo enviar el correo: ' + err);
  }
};

/** Avisa solo la PRIMERA vez que cada invitado abre su enlace (evita correos repetidos). */
const notifyFirstOpen = (rowNumber, nombre, telefono) => {
  const props = PropertiesService.getScriptProperties();
  const key = 'abrio_' + (telefono || nombre || rowNumber);
  if (props.getProperty(key)) return;
  props.setProperty(key, '1');
  sendNotification('👀 ' + (nombre || telefono) + ' abrió su invitación', [
    (nombre || 'Un invitado') + ' acaba de abrir el enlace de la invitación.',
    'Teléfono: ' + (telefono || 'no registrado'),
    'Fila en la hoja: ' + rowNumber,
  ]);
};

const describeGuestAction = ({ accion, valor }) => {
  if (accion === 'confirmacion') {
    return valor === ESTADO.CONFIRMADO
      ? { subject: '✅ confirmó asistencia', detail: 'CONFIRMÓ que asistirá al convivio.' }
      : { subject: '❌ no asistirá', detail: 'DECLINÓ: no podrá asistir al convivio.' };
  }
  if (accion === 'intercambio') {
    return valor === ESTADO.PARTICIPA
      ? { subject: '🎁 participa en el intercambio', detail: 'ACEPTÓ participar en el intercambio sorpresa.' }
      : { subject: '🙅 no participa en el intercambio', detail: 'NO participará en el intercambio sorpresa.' };
  }
  if (accion === 'pago') {
    return { subject: '💸 registró su pago', detail: 'Indicó que YA REALIZÓ su pago de $200 (verifica la transferencia).' };
  }
  return null;
};

const notifyGuestAction = (payload, rowNumber) => {
  const info = describeGuestAction(payload);
  if (!info) return;
  const nombre = payload.invitadoOriginal || payload.telefonoLimpio || 'Un invitado';
  sendNotification(nombre + ' ' + info.subject, [
    nombre + ' ' + info.detail,
    'Teléfono: ' + (payload.telefonoLimpio || 'no registrado'),
    'Fila en la hoja: ' + rowNumber,
  ]);
};

/** Ejecútala una vez desde el editor (o el menú) para autorizar el envío de correos y probar. */
function probarNotificacion() {
  sendNotification('prueba de notificaciones', ['Si recibes este correo, los avisos funcionan correctamente. ✅']);
  SpreadsheetApp.getActiveSpreadsheet().toast('Correo de prueba enviado a ' + getNotifyEmail(), '🎄 Convivio IAFCJ');
}

const resolveGuestRow = (ss, sheet, rows, existingRow, payload) => {
  if (existingRow !== -1) {
    fillMissingGuestData(sheet, existingRow, rows[existingRow - 1], payload);
    return { rowNumber: existingRow, isNew: false };
  }

  if (!payload.invitadoOriginal && !payload.telefonoLimpio) {
    return { rowNumber: -1, isNew: false };
  }

  ensureConfig(ss);
  const rowNumber = createGuestRow(sheet, payload.invitadoOriginal, payload.telefonoLimpio);
  return { rowNumber, isNew: true };
};

const fillMissingGuestData = (sheet, rowNumber, rowValues, { invitadoOriginal, telefonoLimpio }) => {
  if (!rowValues[COL.NOMBRE_GUARDADO - 1] && invitadoOriginal) {
    sheet.getRange(rowNumber, COL.NOMBRE_GUARDADO).setValue(invitadoOriginal);
  }
  if (!cleanDigits(rowValues[COL.WHATSAPP - 1]) && telefonoLimpio) {
    sheet.getRange(rowNumber, COL.TELEFONO).setValue(formatPhoneDisplay(telefonoLimpio));
  }
};

/**
 * Escribe I, J y K en una sola operación por fila.
 * - confirmacion → I: Enviado, J: valor recibido, K: se conserva
 * - pago         → I: Enviado, J: Confirmado,     K: Pagado
 */
const applyGuestAction = (sheet, rowNumber, { accion, valor }) => {
  if (accion === 'intercambio') {
    if ([ESTADO.PARTICIPA, ESTADO.NO_PARTICIPA].includes(valor)) {
      sheet.getRange(rowNumber, COL.INTERCAMBIO).setValue(valor);
    }
    return;
  }

  const range = sheet.getRange(rowNumber, COL.ENVIO, 1, 3);
  const [, , pagoActual] = range.getValues()[0];

  const nextValues = {
    confirmacion: [ESTADO.ENVIADO, valor, pagoActual || ESTADO.PENDIENTE],
    pago: [ESTADO.ENVIADO, ESTADO.CONFIRMADO, valor || ESTADO.PAGADO],
  }[accion];

  if (nextValues) {
    range.setValues([nextValues]);
  }
};

// ============================================================================
// 3. MENÚ, EDICIÓN MANUAL Y DETECCIÓN DE ENVÍO DESDE LA COLUMNA H
// ============================================================================
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🎄 Convivio IAFCJ')
    .addItem('Adecuar filas, fórmulas y tablero ahora', 'adecuarHojaCompleta')
    .addItem('Marcar filas seleccionadas como "Enviado"', 'marcarSeleccionComoEnviado')
    .addItem('Actualizar texto del mensaje de WhatsApp', 'actualizarPlantillaMensaje')
    .addItem('Enviar correo de prueba (notificaciones)', 'probarNotificacion')
    .addToUi();
}

/**
 * Se ejecuta al hacer clic en una celda. Si es un enlace de la Columna H
 * ("📲 Enviar a ..."), marca automáticamente la Columna I como "Enviado".
 * (Disparador simple: después de guardar el script, recarga la hoja una vez).
 */
function onSelectionChange(e) {
  const range = e?.range;
  if (!range || range.getNumRows() !== 1 || range.getNumColumns() !== 1) return;
  if (range.getColumn() !== COL.ENLACE || range.getRow() < 2) return;

  const sheet = range.getSheet();
  if (sheet.getName() !== SHEET_INVITADOS) return;
  if (range.getDisplayValue() === '') return;

  markAsSent(sheet, range.getRow());
}

function marcarSeleccionComoEnviado() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  if (sheet.getName() !== SHEET_INVITADOS) {
    ss.toast(`Selecciona filas en la hoja "${SHEET_INVITADOS}".`, '🎄 Convivio IAFCJ');
    return;
  }

  const range = sheet.getActiveRange();
  const firstRow = Math.max(range.getRow(), 2);
  const lastRow = range.getLastRow();
  if (lastRow < firstRow) return;

  const envioRange = sheet.getRange(firstRow, COL.ENVIO, lastRow - firstRow + 1, 1);
  const updated = envioRange
    .getValues()
    .map(([estado]) => [estado === '' || estado === ESTADO.PENDIENTE ? ESTADO.ENVIADO : estado]);
  envioRange.setValues(updated);

  ss.toast(`${updated.length} fila(s) revisadas.`, '🎄 Convivio IAFCJ');
}

/**
 * Reemplaza el texto de la hoja Configuración (B3) por DEFAULT_TEMPLATE.
 * Necesario porque la plantilla solo se copia a la hoja la primera vez.
 */
function actualizarPlantillaMensaje() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureConfig(ss);
  ss.getRangeByName(NR_PLANTILLA).setValue(DEFAULT_TEMPLATE);
  adecuarHojaCompleta();
  ss.toast('Plantilla, fórmulas (H y L) y columna Intercambio actualizadas.', '🎄 Convivio IAFCJ');
}

function onEdit(e) {
  if (!e?.range) return;
  const sheet = e.range.getSheet();
  if (sheet.getName() !== SHEET_INVITADOS) return;

  const row = e.range.getRow();
  const col = e.range.getColumn();

  if (row >= 2 && col >= COL.TELEFONO && col <= COL.NOMBRE_PUBLICO) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureConfig(ss);
    ensureRowStructure(sheet, row);
    updateSummaryDashboard(ss);
  }
}

// ============================================================================
// 4. HOJA "CONFIGURACIÓN": URL Y PLANTILLA DEL MENSAJE (FUENTE ÚNICA)
// ============================================================================
const ensureConfig = (ss) => {
  if (ss.getRangeByName(NR_URL) && ss.getRangeByName(NR_PLANTILLA)) return;

  const sheet = ss.getSheetByName(SHEET_CONFIG) || ss.insertSheet(SHEET_CONFIG);
  const writeIfEmpty = (a1, value) => {
    const cell = sheet.getRange(a1);
    if (cell.getValue() === '') cell.setValue(value);
    return cell;
  };

  sheet.getRange('A1:B1').setValues([['Parámetro', 'Valor']]).setFontWeight('bold');
  sheet.getRange('A2:A5').setValues([
    ['URL de la invitación'],
    ['Plantilla del mensaje de WhatsApp'],
    ['Comodines disponibles'],
    ['Mensaje general (para compartir)'],
  ]).setFontWeight('bold').setVerticalAlignment('top');

  const urlCell = writeIfEmpty('B2', DEFAULT_URL);
  const templateCell = writeIfEmpty('B3', DEFAULT_TEMPLATE);
  sheet.getRange('B4').setValue(
    '{nombre} → nombre del invitado (con espacio inicial)   •   {enlace} → enlace personalizado de su invitación'
  );
  sheet.getRange('B5').setFormula(
    `=SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(${NR_PLANTILLA}, "{nombre}", ""), "{enlace}", ${NR_URL}), "Esta invitación es personal. ", "")`
  );

  if (!ss.getRangeByName(NR_URL)) ss.setNamedRange(NR_URL, urlCell);
  if (!ss.getRangeByName(NR_PLANTILLA)) ss.setNamedRange(NR_PLANTILLA, templateCell);

  sheet.setColumnWidth(1, 240);
  sheet.setColumnWidth(2, 620);
  sheet.getRange('B3:B5').setWrap(true).setVerticalAlignment('top');
};

// ============================================================================
// 5. FÓRMULAS DE CADA FILA (F, G, H y L)
// ============================================================================
/**
 * L = URL de WhatsApp con el mensaje de la plantilla ya personalizado.
 * H = Hipervínculo "📲 Enviar a ..." que reutiliza L (sin duplicar el texto).
 */
const buildRowFormulas = (r) => {
  const formulaF =
    `=IF(AND(D${r}<>"", LEFT(TRIM(D${r}),1)<>"+"), TRIM(D${r}), ` +
    `IF(AND(E${r}<>"", LEFT(TRIM(E${r}),1)<>"+", TRIM(E${r})<>".", TRIM(E${r})<>"~"), TRIM(E${r}), ""))`;

  const formulaG = `=REGEXREPLACE(TO_TEXT(C${r}), "[^0-9]", "")`;

  const formulaH = `=IF(L${r}="", "", HYPERLINK(L${r}, "📲 Enviar a " & IF(F${r}<>"", F${r}, G${r})))`;

  const formulaL =
    `=IF(G${r}="", "", "https://api.whatsapp.com/send?phone=" & G${r} & "&text=" & ENCODEURL(` +
    `SUBSTITUTE(SUBSTITUTE(${NR_PLANTILLA}, "{nombre}", IF(F${r}<>"", " " & F${r}, "")), ` +
    `"{enlace}", ${NR_URL} & "?" & IF(F${r}<>"", "invitado=" & ENCODEURL(F${r}) & "&", "") & "tel=" & G${r})))`;

  return { formulaF, formulaG, formulaH, formulaL };
};

const applyRowFormulas = (sheet, row) => {
  const { formulaF, formulaG, formulaH, formulaL } = buildRowFormulas(row);
  sheet.getRange(row, COL.NOMBRE, 1, 3).setFormulas([[formulaF, formulaG, formulaH]]);
  sheet.getRange(row, COL.URL_WA).setFormula(formulaL);
};

// ============================================================================
// 6. CREACIÓN Y ADECUACIÓN AUTOMÁTICA DE FILAS Y TABLERO
// ============================================================================
const copyRowStyleAndValidation = (sheet, sourceRow, targetRow) => {
  const source = sheet.getRange(sourceRow, 1, 1, COL.URL_WA);
  const target = sheet.getRange(targetRow, 1, 1, COL.URL_WA);
  source.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  source.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
};

const createGuestRow = (sheet, nombre, telefonoLimpio) => {
  const prevRow = Math.max(sheet.getLastRow(), 2);
  const newRow = sheet.getLastRow() + 1;

  sheet.insertRowAfter(prevRow);
  copyRowStyleAndValidation(sheet, prevRow, newRow);

  const isUsa = telefonoLimpio.length === 11 && telefonoLimpio.startsWith('1');
  const telVisual = formatPhoneDisplay(telefonoLimpio);

  sheet.getRange(newRow, 1, 1, 5).setValues([[
    isUsa ? '+1' : '+52',
    isUsa ? 'United States' : 'Mexico',
    telVisual,
    nombre || telVisual,
    '',
  ]]);

  sheet
    .getRange(newRow, COL.ENVIO, 1, 3)
    .setValues([[ESTADO.PENDIENTE, ESTADO.PENDIENTE, ESTADO.PENDIENTE]]);
  sheet.getRange(newRow, COL.INTERCAMBIO).setValue(ESTADO.PENDIENTE);
  applyRowFormulas(sheet, newRow);

  return newRow;
};

const withRowDefaults = (row) => {
  if (!rowHasGuestData(row)) return row;
  const next = [...row];
  const defaults = [
    [COL.CODIGO, '+52'],
    [COL.PAIS, 'Mexico'],
    [COL.ENVIO, ESTADO.PENDIENTE],
    [COL.CONFIRMACION, ESTADO.PENDIENTE],
    [COL.PAGO, ESTADO.PENDIENTE],
    [COL.INTERCAMBIO, ESTADO.PENDIENTE],
  ];
  defaults
    .filter(([col]) => next[col - 1] === '')
    .forEach(([col, value]) => { next[col - 1] = value; });
  return next;
};

const ensureRowStructure = (sheet, row) => {
  const values = sheet.getRange(row, 1, 1, COL.INTERCAMBIO).getValues()[0];
  if (!rowHasGuestData(values)) return;

  if (row > 2) {
    copyRowStyleAndValidation(sheet, 2, row);
  }

  const next = withRowDefaults(values);
  sheet.getRange(row, COL.CODIGO, 1, 2).setValues([next.slice(0, 2)]);
  sheet.getRange(row, COL.ENVIO, 1, 3).setValues([next.slice(COL.ENVIO - 1, COL.PAGO)]);
  sheet.getRange(row, COL.INTERCAMBIO).setValue(next[COL.INTERCAMBIO - 1]);
  applyRowFormulas(sheet, row);
};

function adecuarHojaCompleta() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_INVITADOS);
  if (!sheet) return;

  if (sheet.getMaxColumns() < COL.INTERCAMBIO) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), COL.INTERCAMBIO - sheet.getMaxColumns());
  }

  ensureConfig(ss);

  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const total = lastRow - 1;

    // 1. Listas desplegables en I, J y K hasta la última fila
    const buildListRule = (options) =>
      SpreadsheetApp.newDataValidation().requireValueInList(options, true).setAllowInvalid(false).build();

    [
      { col: COL.ENVIO, options: [ESTADO.PENDIENTE, ESTADO.ENVIADO] },
      { col: COL.CONFIRMACION, options: [ESTADO.PENDIENTE, ESTADO.CONFIRMADO, ESTADO.NO_ASISTE] },
      { col: COL.PAGO, options: [ESTADO.PENDIENTE, ESTADO.PAGADO] },
      { col: COL.INTERCAMBIO, options: [ESTADO.PENDIENTE, ESTADO.PARTICIPA, ESTADO.NO_PARTICIPA] },
    ].forEach(({ col, options }) => {
      sheet.getRange(2, col, total, 1).setDataValidation(buildListRule(options));
    });

    // 2. Valores por defecto (A, B, I, J, K) en una sola escritura por bloque
    const rows = sheet.getRange(2, 1, total, COL.INTERCAMBIO).getValues().map(withRowDefaults);
    sheet.getRange(2, COL.CODIGO, total, 2).setValues(rows.map((row) => row.slice(0, 2)));
    sheet.getRange(2, COL.ENVIO, total, 3).setValues(rows.map((row) => row.slice(COL.ENVIO - 1, COL.PAGO)));
    sheet.getRange(2, COL.INTERCAMBIO, total, 1).setValues(rows.map((row) => [row[COL.INTERCAMBIO - 1]]));

    // 3. Fórmulas F, G, H y L en bloque
    const formulas = rows.map((row, idx) =>
      rowHasGuestData(row) ? buildRowFormulas(idx + 2) : { formulaF: '', formulaG: '', formulaH: '', formulaL: '' }
    );
    sheet
      .getRange(2, COL.NOMBRE, total, 3)
      .setFormulas(formulas.map(({ formulaF, formulaG, formulaH }) => [formulaF, formulaG, formulaH]));
    sheet.getRange(2, COL.URL_WA, total, 1).setFormulas(formulas.map(({ formulaL }) => [formulaL]));
  }

  // 3b. Columna M "Intercambio sorpresa"
  ensureSwapColumn(sheet);

  // 4. Tablero "Resumen Convivio" con rangos dinámicos
  updateSummaryDashboard(ss);
  ss.toast('Filas, fórmulas y tablero actualizados.', '🎄 Convivio IAFCJ');
}

/**
 * Crea/repara la columna M: encabezado (con el formato del encabezado de L),
 * valor "Pendiente" en filas con datos y lista desplegable.
 */
const ensureSwapColumn = (sheet) => {
  if (sheet.getMaxColumns() < COL.INTERCAMBIO) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), COL.INTERCAMBIO - sheet.getMaxColumns());
  }
  const header = sheet.getRange(1, COL.INTERCAMBIO);
  sheet.getRange(1, COL.URL_WA).copyTo(header, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  header.setValue('Intercambio sorpresa').setFontWeight('bold');

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const total = lastRow - 1;

  const range = sheet.getRange(2, COL.INTERCAMBIO, total, 1);
  const guestRows = sheet.getRange(2, 1, total, COL.PAGO).getValues();
  const current = range.getValues();
  range.setValues(current.map(([v], i) => [v === '' && rowHasGuestData(guestRows[i]) ? ESTADO.PENDIENTE : v]));
  range.setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList([ESTADO.PENDIENTE, ESTADO.PARTICIPA, ESTADO.NO_PARTICIPA], true)
      .setAllowInvalid(false)
      .build()
  );
  sheet.setColumnWidth(COL.INTERCAMBIO, 160);
};

const updateSummaryDashboard = (ss) => {
  const resumen = ss.getSheetByName(SHEET_RESUMEN);
  if (!resumen) return;

  const ref = `'${SHEET_INVITADOS}'!`;
  const totalFormula = `=COUNTA(${ref}I2:I)`;

  const formulas = [
    ['B6', totalFormula],
    ['C6', `=COUNTIF(${ref}I2:I, "Enviado")`],
    ['D6', `=COUNTIF(${ref}J2:J, "Confirmado")`],
    ['E6', `=COUNTIF(${ref}K2:K, "Pagado")`],
    ['F6', `=COUNTIF(${ref}K2:K, "Pagado")*200`],

    ['B7', '="100% de la lista (" & B6 & ")"'],
    ['C7', `="Pendientes: " & COUNTIF(${ref}I2:I, "Pendiente")`],
    ['D7', `="Pendientes: " & COUNTIF(${ref}J2:J, "Pendiente")`],
    ['E7', `="Por cobrar: " & COUNTIF(${ref}K2:K, "Pendiente")`],

    ['C11', totalFormula],
    ['C12', `=COUNTIF(${ref}I2:I, "Enviado")`],
    ['C13', `=COUNTIF(${ref}I2:I, "Pendiente")`],
    ['C14', `=COUNTIF(${ref}J2:J, "Confirmado")`],
    ['C15', `=COUNTIF(${ref}J2:J, "Pendiente")`],
    ['C16', `=COUNTIF(${ref}J2:J, "No asiste")`],

    ['D11', '=IF($C$11>0, C11/$C$11, 0)'],
    ['D12', '=IF($C$11>0, C12/$C$11, 0)'],
    ['D13', '=IF($C$11>0, C13/$C$11, 0)'],
    ['D14', '=IF($C$11>0, C14/$C$11, 0)'],
    ['D15', '=IF($C$11>0, C15/$C$11, 0)'],
    ['D16', '=IF($C$11>0, C16/$C$11, 0)'],

    ['F11', `=COUNTIF(${ref}K2:K, "Pagado")*200`],
    ['F12', `=COUNTIFS(${ref}J2:J, "Confirmado", ${ref}K2:K, "Pendiente")*200`],
    ['F13', `=COUNTIF(${ref}J2:J, "Confirmado")*200`],
    ['F14', `=COUNTIF(${ref}K2:K, "Pendiente")*200`],
    ['E15', '="Potencial total (" & C11 & " invitados x $200)"'],
    ['F15', '=C11*200'],
    ['F16', '=IF(F13>0, F11/F13, 0)'],
  ];

  formulas.forEach(([cell, formula]) => resumen.getRange(cell).setFormula(formula));
};
