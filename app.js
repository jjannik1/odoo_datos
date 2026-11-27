const ARCHIVO_DB = './odoo.sqlite';
const NOMBRE_IDB = 'OdooSQLiteStorage';
const MAX_FILAS_RENDER = 500;

let db = null;

const elEstado = document.getElementById('estado');
const elSelectorTablas = document.getElementById('selector-tablas');
const elEditor = document.getElementById('editor-sql');
const elBtnEjecutar = document.getElementById('btn-ejecutar');
const elBtnLimpiarCache = document.getElementById('btn-limpiar-cache');
const elInfoResultados = document.getElementById('info-resultados');
const elContenedorTabla = document.getElementById('contenedor-tabla');

function actualizarEstado(mensaje, esError = false) {
  elEstado.textContent = mensaje;
  elEstado.className = esError ? 'estado error' : 'estado';
}

// Guarda y lee el archivo desde IndexedDB (funciona en localhost y en GitHub Pages)
function obtenerBytesBaseDatos() {
  return new Promise((resolve, reject) => {
    const reqDB = indexedDB.open(NOMBRE_IDB, 1);

    reqDB.onupgradeneeded = e => {
      e.target.result.createObjectStore('archivos');
    };

    reqDB.onsuccess = async e => {
      const idb = e.target.result;
      const tx = idb.transaction('archivos', 'readonly');
      const reqGet = tx.objectStore('archivos').get(ARCHIVO_DB);

      reqGet.onsuccess = async () => {
        if (reqGet.result) {
          actualizarEstado('Cargando desde memoria local rápida (IndexedDB)...');
          return resolve(reqGet.result);
        }

        try {
          actualizarEstado(`Descargando ${ARCHIVO_DB}...`);
          const resp = await fetch(ARCHIVO_DB);
          if (!resp.ok) throw new Error(`No se pudo cargar ${ARCHIVO_DB} (HTTP ${resp.status})`);
          const buffer = await resp.arrayBuffer();

          const txWrite = idb.transaction('archivos', 'readwrite');
          txWrite.objectStore('archivos').put(buffer, ARCHIVO_DB);
          resolve(buffer);
        } catch (err) {
          reject(err);
        }
      };

      reqGet.onerror = () => reject(new Error('Error leyendo IndexedDB'));
    };

    reqDB.onerror = () => reject(new Error('No se pudo abrir IndexedDB'));
  });
}

async function iniciar() {
  try {
    const SQL = await initSqlJs({
      locateFile: file => `./${file}`
    });

    const arrayBuffer = await obtenerBytesBaseDatos();
    actualizarEstado('Montando base de datos en memoria...');
    db = new SQL.Database(new Uint8Array(arrayBuffer));

    cargarListaTablas();
    elBtnEjecutar.disabled = false;
    elSelectorTablas.disabled = false;
    actualizarEstado('Base de datos lista. Selecciona una tabla o escribe tu consulta SQL.');
    ejecutarConsulta();
  } catch (error) {
    console.error(error);
    actualizarEstado(`Error: ${error.message}`, true);
  }
}

function cargarListaTablas() {
  const res = db.exec("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;");
  elSelectorTablas.innerHTML = '<option value="">-- Seleccionar tabla rápida --</option>';
  if (res.length > 0) {
    res.at(0).values.forEach(([nombreTabla]) => {
      const option = document.createElement('option');
      option.value = nombreTabla;
      option.textContent = nombreTabla;
      elSelectorTablas.appendChild(option);
    });
  }
}

function ejecutarConsulta() {
  if (!db) return;
  const sql = elEditor.value.trim();
  if (!sql) return;

  const inicio = performance.now();
  try {
    const resultados = db.exec(sql);
    const tiempo = (performance.now() - inicio).toFixed(1);

    if (resultados.length === 0) {
      elInfoResultados.textContent = `Consulta ejecutada en ${tiempo} ms (0 filas devueltas).`;
      elContenedorTabla.innerHTML = '';
      return;
    }

    const { columns, values } = resultados.at(0);
    const totalFilas = values.length;
    const filasAMostrar = values.slice(0, MAX_FILAS_RENDER);

    let textoInfo = `Mostrando ${filasAMostrar.length} de ${totalFilas} filas (${tiempo} ms)`;
    if (totalFilas > MAX_FILAS_RENDER) {
      textoInfo += ` — Limitado a ${MAX_FILAS_RENDER} filas para no saturar el navegador.`;
    }
    elInfoResultados.textContent = textoInfo;

    renderizarTabla(columns, filasAMostrar);
    actualizarEstado('Consulta ejecutada correctamente.');
  } catch (error) {
    actualizarEstado(`Error SQL: ${error.message}`, true);
    elContenedorTabla.innerHTML = '';
    elInfoResultados.textContent = '';
  }
}

function renderizarTabla(columnas, filas) {
  const tabla = document.createElement('table');
  const thead = document.createElement('thead');
  const trHead = document.createElement('tr');

  columnas.forEach(col => {
    const th = document.createElement('th');
    th.textContent = col;
    trHead.appendChild(th);
  });
  thead.appendChild(trHead);
  tabla.appendChild(thead);

  const tbody = document.createElement('tbody');
  filas.forEach(fila => {
    const tr = document.createElement('tr');
    fila.forEach(celda => {
      const td = document.createElement('td');
      td.textContent = celda === null ? 'NULL' : celda;
      td.title = celda === null ? 'NULL' : celda;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  tabla.appendChild(tbody);

  elContenedorTabla.innerHTML = '';
  elContenedorTabla.appendChild(tabla);
}

// Eventos
elBtnEjecutar.addEventListener('click', ejecutarConsulta);

elEditor.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key === 'Enter') {
    ejecutarConsulta();
  }
});

elSelectorTablas.addEventListener('change', e => {
  const tabla = e.target.value;
  if (tabla) {
    elEditor.value = `SELECT * FROM "${tabla}" LIMIT 50;`;
    ejecutarConsulta();
  }
});

elBtnLimpiarCache.addEventListener('click', () => {
  const req = indexedDB.deleteDatabase(NOMBRE_IDB);
  req.onsuccess = () => location.reload();
  req.onerror = () => location.reload();
});

iniciar();
