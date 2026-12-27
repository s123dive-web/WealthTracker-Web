/**
 * WealthTracker bridge. Paste this file into the Sheet's own Apps Script project
 * (Extensions > Apps Script) and deploy it as a web app. Steps: docs/setup.md.
 *
 * It lets the WealthTracker Worker read and write THIS spreadsheet only, and only
 * when the request carries the password stored in the script property BRIDGE_SECRET.
 * It holds no data and no password itself.
 *
 * Needs the advanced service "Google Sheets API" (Editor > Services > Add a service).
 */

var ALLOWED_WRITES = ['updateCells', 'deleteDimension', 'appendDimension', 'copyPaste'];
var META_FIELDS = 'sheets.properties(sheetId,title,gridProperties.rowCount)';

function doPost(e) {
  var input;
  try {
    input = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply_({ ok: false, status: 400, message: 'bad request' });
  }

  var secret = PropertiesService.getScriptProperties().getProperty('BRIDGE_SECRET');
  if (!secret || secret.length < 32) return reply_({ ok: false, status: 500, message: 'BRIDGE_SECRET is not set' });
  if (!sameText_(String(input.secret || ''), secret)) return reply_({ ok: false, status: 401, message: 'not allowed' });

  var id = SpreadsheetApp.getActiveSpreadsheet().getId();
  try {
    if (input.op === 'read') {
      if (!isTextList_(input.ranges)) return reply_({ ok: false, status: 400, message: 'bad ranges' });
      return reply_({
        ok: true,
        status: 200,
        result: Sheets.Spreadsheets.Values.batchGet(id, {
          ranges: input.ranges,
          valueRenderOption: 'UNFORMATTED_VALUE',
          dateTimeRenderOption: 'SERIAL_NUMBER'
        })
      });
    }
    if (input.op === 'meta') {
      return reply_({ ok: true, status: 200, result: Sheets.Spreadsheets.get(id, { fields: META_FIELDS }) });
    }
    if (input.op === 'write') {
      if (!isAllowedWrite_(input.requests)) return reply_({ ok: false, status: 400, message: 'write not allowed' });
      Sheets.Spreadsheets.batchUpdate({ requests: input.requests }, id);
      return reply_({ ok: true, status: 200, result: {} });
    }
    return reply_({ ok: false, status: 400, message: 'unknown op' });
  } catch (err) {
    // No cell values are put in the reply or the log.
    var code = err && err.details && err.details.code ? Number(err.details.code) : 500;
    return reply_({ ok: false, status: code, message: 'sheets error' });
  }
}

/** A browser visit shows nothing useful. */
function doGet() {
  return ContentService.createTextOutput('WealthTracker bridge');
}

function reply_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function isTextList_(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return false;
  for (var i = 0; i < value.length; i++) if (typeof value[i] !== 'string') return false;
  return true;
}

/** Every request must be exactly one of the four kinds the app uses. */
function isAllowedWrite_(requests) {
  if (!Array.isArray(requests) || requests.length === 0 || requests.length > 50) return false;
  for (var i = 0; i < requests.length; i++) {
    var keys = requests[i] && typeof requests[i] === 'object' ? Object.keys(requests[i]) : [];
    if (keys.length !== 1 || ALLOWED_WRITES.indexOf(keys[0]) < 0) return false;
  }
  return true;
}

/** Compares two texts without stopping at the first difference. */
function sameText_(a, b) {
  var diff = a.length ^ b.length;
  for (var i = 0; i < b.length; i++) diff |= (a.charCodeAt(i % (a.length || 1)) || 0) ^ b.charCodeAt(i);
  return diff === 0;
}
