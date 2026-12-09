// ============================================================================
// CONFIGURACIÓN GENERAL
// ============================================================================
const SHEET_INVITADOS = 'Jóvenes 1ra. IAFCJ Tepic';
const SHEET_RESUMEN = 'Resumen Convivio';

// URL pública donde está desplegada la invitación
const INVITACION_WEB_URL = 'https://invitacion-convivio-jovenes.vercel.app/';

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

const parsePayload = (rawBody) => {
  const data = JSON.parse(rawBody);
  const invitadoOriginal = (data.invitado ?? '').toString().trim();
  return {
    invitadoOriginal,
    invitadoBusqueda: normalizeText(invitadoOriginal),
    telefonoLimpio: cleanDigits(data.telefono),
    accion: data.accion, // "confirmacion" o "pago"
    valor: data.valor,   // "Confirmado", "No asiste" o "Pagado"
    baseUrl: data.baseUrl || '',
  };
};

/**
 * Busca la fila del invitado por teléfono (Col G = índice 6, últimos 10 dígitos)
 * o por Nombre para Saludo (Col F = índice 5). Devuelve número de fila (1-based) o -1.
 */
const findGuestRowNumber = (rows, { invitadoBusqueda, telefonoLimpio }) => {
  const matchIndex = rows.slice(1).findIndex((row) => {
    const telFila = cleanDigits(row[6]);
    const nomFila = normalizeText(row[5]);
    const coincideTel = telefonoLimpio.length >= 10 && telFila.endsWith(telefonoLimpio.slice(-10));
    const coincideNom = invitadoBusqueda !== '' && nomFila === invitadoBusqueda;
    return coincideTel || coincideNom;
  });

  return matchIndex === -1 ? -1 : matchIndex + 2;
};

// ============================================================================
// 1. WEBHOOK GET: Consulta el estado actual del invitado en la hoja
// ============================================================================
function doGet(e) {
  try {
    const params = e?.parameter || {};
    const invitadoOriginal = (params.invitado || params.nombre || '').toString().trim();
    const query = {
      invitadoOriginal,
      invitadoBusqueda: normalizeText(invitadoOriginal),
      telefonoLimpio: cleanDigits(params.tel || params.telefono),
    };

    if (!query.invitadoBusqueda && !query.telefonoLimpio) {
      return jsonResponse({ status: 'ok', found: false });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_INVITADOS);
    const rows = sheet.getRange(1, 1, sheet.getLastRow(), 11).getValues();
    const rowNumber = findGuestRowNumber(rows, query);

    if (rowNumber === -1) {
      return jsonResponse({ status: 'ok', found: false });
    }

    const row = rows[rowNumber - 1];
    return jsonResponse({
      status: 'ok',
      found: true,
      fila: rowNumber,
      invitado: (row[5] || row[3] || '').toString().trim(),
      telefono: cleanDigits(row[6]),
      confirmacion: (row[9] || 'Pendiente').toString().trim(),
      pago: (row[10] || 'Pendiente').toString().trim(),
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
    const baseUrl = resolveBaseInvitationUrl(payload.baseUrl);

    const rows = sheet.getRange(1, 1, sheet.getLastRow(), 11).getValues();
    const existingRow = findGuestRowNumber(rows, payload);

    const { rowNumber, isNew } = resolveGuestRow(sheet, rows, existingRow, payload, baseUrl);

    if (rowNumber !== -1) {
      applyGuestAction(sheet, rowNumber, payload);
    }

    if (isNew) {
      adecuarHojaCompleta();
    }

    return jsonResponse({ status: 'ok', fila: rowNumber, nuevo: isNew });
  } catch (err) {
    return jsonResponse({ status: 'error', mensaje: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

const resolveGuestRow = (sheet, rows, existingRow, payload, baseUrl) => {
  if (existingRow !== -1) {
    fillMissingGuestData(sheet, existingRow, rows[existingRow - 1], payload);
    return { rowNumber: existingRow, isNew: false };
  }

  if (!payload.invitadoOriginal && !payload.telefonoLimpio) {
    return { rowNumber: -1, isNew: false };
  }

  const rowNumber = createGuestRow(sheet, payload.invitadoOriginal, payload.telefonoLimpio, baseUrl);
  return { rowNumber, isNew: true };
};

const fillMissingGuestData = (sheet, rowNumber, rowValues, { invitadoOriginal, telefonoLimpio }) => {
  if (!rowValues[3] && invitadoOriginal) {
    sheet.getRange(rowNumber, 4).setValue(invitadoOriginal); // Col D: Saved Name
  }
  if (!cleanDigits(rowValues[6]) && telefonoLimpio) {
    sheet.getRange(rowNumber, 3).setValue(formatPhoneDisplay(telefonoLimpio)); // Col C: Phone
  }
};

const applyGuestAction = (sheet, rowNumber, { accion, valor }) => {
  if (accion === 'confirmacion') {
    sheet.getRange(rowNumber, 9).setValue('Enviado'); // Columna I: Marca como enviada
    sheet.getRange(rowNumber, 10).setValue(valor);    // Columna J: Confirmación
    return;
  }
  if (accion === 'pago') {
    sheet.getRange(rowNumber, 9).setValue('Enviado');     // Columna I: Marca como enviada
    sheet.getRange(rowNumber, 10).setValue('Confirmado'); // Columna J: Asegura confirmación
    sheet.getRange(rowNumber, 11).setValue(valor);        // Columna K: Pago ($200)
  }
};

// ============================================================================
// 2. AUTOMATIZACIÓN AL EDITAR MANUALMENTE LA HOJA Y MENÚ PERSONALIZADO
// ============================================================================
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🎄 Convivio IAFCJ')
    .addItem('Adecuar filas, fórmulas y tablero ahora', 'adecuarHojaCompleta')
    .addToUi();
}

function onEdit(e) {
  if (!e?.range) return;
  const sheet = e.range.getSheet();
  if (sheet.getName() !== SHEET_INVITADOS) return;

  const row = e.range.getRow();
  const col = e.range.getColumn();

  if (row >= 2 && col >= 3 && col <= 5) {
    const baseUrl = resolveBaseInvitationUrl('');
    ensureRowStructure(sheet, row, baseUrl);
    updateSummaryDashboard(SpreadsheetApp.getActiveSpreadsheet());
  }
}

// ============================================================================
// 3. CREACIÓN Y ADECUACIÓN AUTOMÁTICA DE FILAS Y TABLERO
// ============================================================================
const copyRowStyleAndValidation = (sheet, sourceRow, targetRow) => {
  const source = sheet.getRange(sourceRow, 1, 1, 12);
  const target = sheet.getRange(targetRow, 1, 1, 12);
  source.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  source.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
};

const createGuestRow = (sheet, nombre, telefonoLimpio, baseUrl) => {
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

  sheet.getRange(newRow, 9, 1, 3).setValues([['Pendiente', 'Pendiente', 'Pendiente']]);
  applyRowFormulas(sheet, newRow, baseUrl);

  return newRow;
};

const ensureRowStructure = (sheet, row, baseUrl) => {
  const values = sheet.getRange(row, 1, 1, 11).getValues()[0];
  const hasData = [values[2], values[3], values[4]].some((v) => v !== '');
  if (!hasData) return;

  if (row > 2) {
    copyRowStyleAndValidation(sheet, 2, row);
  }

  const defaults = [
    { col: 1, current: values[0], fallback: '+52' },
    { col: 2, current: values[1], fallback: 'Mexico' },
    { col: 9, current: values[8], fallback: 'Pendiente' },
    { col: 10, current: values[9], fallback: 'Pendiente' },
    { col: 11, current: values[10], fallback: 'Pendiente' },
  ];

  defaults
    .filter(({ current }) => !current)
    .forEach(({ col, fallback }) => sheet.getRange(row, col).setValue(fallback));

  const formulas = sheet.getRange(row, 6, 1, 3).getFormulas()[0];
  if (formulas.some((f) => !f)) {
    applyRowFormulas(sheet, row, baseUrl);
  }
};

const buildRowFormulas = (r, baseUrl) => {
  const formulaF =
    `=IF(AND(D${r}<>"", LEFT(TRIM(D${r}),1)<>"+"), TRIM(D${r}), ` +
    `IF(AND(E${r}<>"", LEFT(TRIM(E${r}),1)<>"+", TRIM(E${r})<>".", TRIM(E${r})<>"~"), TRIM(E${r}), ""))`;

  const formulaG = `=REGEXREPLACE(TO_TEXT(C${r}), "[^0-9]", "")`;

  const bloqueLinkWeb = baseUrl
    ? (() => {
        const sep = baseUrl.includes('?') ? '&' : '?';
        const exprUrl =
          `"${baseUrl}"` +
          ` & IF(OR(F${r}<>"", G${r}<>""), "${sep}", "")` +
          ` & IF(F${r}<>"", "invitado=" & ENCODEURL(F${r}), "")` +
          ` & IF(AND(F${r}<>"", G${r}<>""), "&", "")` +
          ` & IF(G${r}<>"", "tel=" & ENCODEURL(G${r}), "")`;
        return ` & CHAR(10) & CHAR(10) & "✨ *Abre tu invitación interactiva y confirma aquí:*" & CHAR(10) & ${exprUrl}`;
      })()
    : '';

  const formulaH =
    `=HYPERLINK("https://api.whatsapp.com/send?phone=" & G${r} & "&text=" & ENCODEURL(` +
    `IF(F${r}<>"","¡Hola " & F${r} & "! 👋","¡Hola! 👋") & CHAR(10) & CHAR(10) & ` +
    `"Te invitamos con mucha alegría de parte de la Red de Jóvenes 1ra IAFCJ a nuestro *Convivio de Fin de Año* 🎄✨" & CHAR(10) & CHAR(10) & ` +
    `"📅 *Fecha:* Sábado 12 de Diciembre del 2026" & CHAR(10) & ` +
    `"⏰ *Hora:* A partir de las 7:00 PM" & CHAR(10) & ` +
    `"📍 *Lugar:* Calle Brillante #14, Col. El Pedregal" & CHAR(10) & ` +
    `"🎁 *Dinámica:* Trae un regalo sorpresa para intercambio" & CHAR(10) & ` +
    `"🎉 *Tema:* ¡Navideño!" & CHAR(10) & ` +
    `"💵 *Cooperación:* $200 por persona" & CHAR(10) & ` +
    `"🗓️ *Fecha límite de pago:* Viernes 11 de Diciembre (para tener margen de preparar todo lo necesario y ofrecer lo mejor a cada invitado)"` +
    bloqueLinkWeb +
    ` & CHAR(10) & CHAR(10) & "💳 *Datos de pago para la cooperación:*" & CHAR(10) & CHAR(10) & ` +
    `"*Opción 1 - Mercado Pago W / Dimo®*" & CHAR(10) & ` +
    `"• CLABE: 722969020192428986" & CHAR(10) & ` +
    `"• Beneficiario: Michelle De La Torre Rosas" & CHAR(10) & ` +
    `"• Institución: Mercado Pago W" & CHAR(10) & ` +
    `"• Celular vinculado a Dimo®: 523112552421" & CHAR(10) & ` +
    `"(Enviar comprobante de pago al 523112552421)" & CHAR(10) & CHAR(10) & ` +
    `"*Opción 2 - BanCoppel*" & CHAR(10) & ` +
    `"• Tarjeta: 4169160649804771" & CHAR(10) & ` +
    `"• Beneficiario: Alma Daniela Coutiño" & CHAR(10) & ` +
    `"• Institución: BanCoppel" & CHAR(10) & CHAR(10) & ` +
    `"¡Esperamos contar contigo para celebrar juntos! 🙌" & CHAR(10) & CHAR(10) & ` +
    `"📌 _Nota: Esta invitación es personal. Si gustas invitar a alguien más, compárteme sus datos para hacerle llegar su invitación de forma personal._"` +
    `), "📲 Enviar a " & IF(F${r}<>"", F${r}, G${r}))`;

  const formulaL =
    `="https://api.whatsapp.com/send?phone=" & G${r} & "&text=" & ENCODEURL(` +
    `"¡Hola" & IF(F${r}<>"", " " & F${r}, "") & "! 👋 Te invito personalmente al *Convivio de Fin de Año* (Red de Jóvenes 1ra IAFCJ) este Sábado 12 de Dic, 7:00 PM en Calle Brillante #14, Col. El Pedregal. Trae regalo sorpresa para intercambio, tema navideño, cooperación $200."` +
    (baseUrl ? bloqueLinkWeb : ' & " Confírmame si asistes."') +
    `)`;

  return { formulaF, formulaG, formulaH, formulaL };
};

const applyRowFormulas = (sheet, row, baseUrl) => {
  const { formulaF, formulaG, formulaH, formulaL } = buildRowFormulas(row, baseUrl);
  sheet.getRange(row, 6).setFormula(formulaF);
  sheet.getRange(row, 7).setFormula(formulaG);
  sheet.getRange(row, 8).setFormula(formulaH);
  sheet.getRange(row, 12).setFormula(formulaL);
};

function adecuarHojaCompleta() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_INVITADOS);
  if (!sheet) return;

  const baseUrl = resolveBaseInvitationUrl('');
  const lastRow = Math.max(sheet.getLastRow(), 2);

  if (lastRow >= 2) {
    const buildListRule = (options) =>
      SpreadsheetApp.newDataValidation().requireValueInList(options, true).setAllowInvalid(false).build();

    const validationColumns = [
      { col: 9, options: ['Pendiente', 'Enviado'] },
      { col: 10, options: ['Pendiente', 'Confirmado', 'No asiste'] },
      { col: 11, options: ['Pendiente', 'Pagado'] },
    ];

    validationColumns.forEach(({ col, options }) => {
      sheet.getRange(2, col, lastRow - 1, 1).setDataValidation(buildListRule(options));
    });

    Array.from({ length: lastRow - 1 }, (_, idx) => idx + 2).forEach((row) => {
      ensureRowStructure(sheet, row, baseUrl);
      if (baseUrl) {
        applyRowFormulas(sheet, row, baseUrl);
      }
    });
  }

  updateSummaryDashboard(ss);
}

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

// ============================================================================
// UTILIDAD DE URL BASE
// ============================================================================
const resolveBaseInvitationUrl = (candidata) => {
  const props = PropertiesService.getScriptProperties();
  if (INVITACION_WEB_URL.trim() !== '') {
    return INVITACION_WEB_URL.trim();
  }
  if (candidata && /^https?:\/\//i.test(candidata) && !/localhost|127\.0\.0\.1/i.test(candidata)) {
    props.setProperty('INVITACION_WEB_URL', candidata.trim());
    return candidata.trim();
  }
  return props.getProperty('INVITACION_WEB_URL') || '';
};
