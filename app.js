import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite/dist/index.js';
import { pg_trgm } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite/dist/contrib/pg_trgm.js';

const ARCHIVO_SQL = './odoo_pruebas_limpio.sql';
// Usar v2 para evitar reutilizar la importación fallida
const NOMBRE_BD = 'idb://odoo-pglite-v5';

const MAX_FILAS_RENDER = 500;

let db = null;

// ELEMENTOS HTML
const elEstado = document.getElementById('estado');
const elSelectorTablas = document.getElementById('selector-tablas');
const elEditor = document.getElementById('editor-sql');
const elBtnEjecutar = document.getElementById('btn-ejecutar');
const elBtnRecargar = document.getElementById('btn-recargar');
const elInfoResultados = document.getElementById('info-resultados');
const elContenedorTabla = document.getElementById('contenedor-tabla');

function actualizarEstado(mensaje, esError = false) {
    elEstado.textContent = mensaje;
    elEstado.className = esError ? 'estado error' : 'estado';
}

// INICIAR PGLITE
async function iniciar() {
    try {
        actualizarEstado('Iniciando PostgreSQL WebAssembly...');

        db = await PGlite.create({
            dataDir: NOMBRE_BD,
            extensions: {
                pg_trgm
            }
        });

        actualizarEstado('Comprobando base de datos...');

        // Comprobar si ya se importó el SQL
        const comprobacion = await db.query(`
            SELECT to_regclass('public._pglite_import_status') IS NOT NULL AS imported;
        `);

        const importada = comprobacion.rows[0].imported;

        if (!importada) {
            await importarSQL();
        } else {
            actualizarEstado('Base de datos recuperada desde IndexedDB.');
        }

        await cargarListaTablas();

        elBtnEjecutar.disabled = false;
        elSelectorTablas.disabled = false;

        actualizarEstado('PostgreSQL listo. Puedes ejecutar consultas.');

        await ejecutarConsulta();

    } catch (error) {
        console.error(error);
        actualizarEstado(`Error: ${error.message}`, true);
    }
}

// IMPORTAR ARCHIVO SQL
async function importarSQL() {
    actualizarEstado(`Descargando ${ARCHIVO_SQL}...`);

    const respuesta = await fetch(ARCHIVO_SQL);

    if (!respuesta.ok) {
        throw new Error(
            `No se pudo descargar ${ARCHIVO_SQL}: HTTP ${respuesta.status}`
        );
    }

    const sql = await respuesta.text();

    if (!sql.trim()) {
        throw new Error('El archivo SQL está vacío.');
    }

    actualizarEstado('Importando base de datos PostgreSQL...');

    const inicio = performance.now();

    // Ejecutar el volcado SQL
    await db.exec(sql);

    // Marcar importación completada
    await db.exec(`
        CREATE TABLE public._pglite_import_status (
            id INTEGER PRIMARY KEY,
            imported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        INSERT INTO public._pglite_import_status (id)
        VALUES (1);
    `);

    const tiempo = (performance.now() - inicio).toFixed(1);

    actualizarEstado(`Importación completada en ${tiempo} ms.`);
}

// CARGAR TABLAS
async function cargarListaTablas() {
    const resultado = await db.query(`
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
          AND tablename <> '_pglite_import_status'
        ORDER BY tablename;
    `);

    elSelectorTablas.innerHTML =
        '<option value="">-- Seleccionar tabla rápida --</option>';

    resultado.rows.forEach(fila => {
        const option = document.createElement('option');

        option.value = fila.tablename;
        option.textContent = fila.tablename;

        elSelectorTablas.appendChild(option);
    });
}

// EJECUTAR SQL
async function ejecutarConsulta() {
    if (!db) return;

    const sql = elEditor.value.trim();

    if (!sql) return;

    const inicio = performance.now();

    elBtnEjecutar.disabled = true;

    try {
        actualizarEstado('Ejecutando consulta...');

        const resultados = await db.exec(sql);

        const tiempo = (performance.now() - inicio).toFixed(1);

        // Obtener el último resultado con columnas
        const resultado = [...resultados]
            .reverse()
            .find(r => r.fields && r.fields.length > 0);

        if (!resultado) {
            elInfoResultados.textContent =
                `Consulta ejecutada correctamente en ${tiempo} ms.`;

            elContenedorTabla.innerHTML = '';

            actualizarEstado('Consulta ejecutada correctamente.');
            return;
        }

        const columnas = resultado.fields.map(c => c.name);
        const filas = resultado.rows;

        const totalFilas = filas.length;
        const filasAMostrar = filas.slice(0, MAX_FILAS_RENDER);

        let texto =
            `Mostrando ${filasAMostrar.length} de ${totalFilas} filas (${tiempo} ms)`;

        if (totalFilas > MAX_FILAS_RENDER) {
            texto += ` — Limitado a ${MAX_FILAS_RENDER} filas.`;
        }

        elInfoResultados.textContent = texto;

        renderizarTabla(columnas, filasAMostrar);

        actualizarEstado('Consulta ejecutada correctamente.');

    } catch (error) {
        console.error(error);

        actualizarEstado(`Error SQL: ${error.message}`, true);

        elInfoResultados.textContent = '';
        elContenedorTabla.innerHTML = '';

    } finally {
        elBtnEjecutar.disabled = false;
    }
}

// RENDERIZAR TABLA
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

        columnas.forEach(col => {
            const td = document.createElement('td');

            const valor = fila[col];

            const texto = valor === null
                ? 'NULL'
                : typeof valor === 'object'
                    ? JSON.stringify(valor)
                    : String(valor);

            td.textContent = texto;
            td.title = texto;

            tr.appendChild(td);
        });

        tbody.appendChild(tr);
    });

    tabla.appendChild(tbody);

    elContenedorTabla.innerHTML = '';
    elContenedorTabla.appendChild(tabla);
}

// EVENTOS
elBtnEjecutar.addEventListener('click', ejecutarConsulta);

elEditor.addEventListener('keydown', e => {
    if (e.ctrlKey && e.key === 'Enter') {
        ejecutarConsulta();
    }
});

elSelectorTablas.addEventListener('change', e => {
    const tabla = e.target.value;

    if (tabla) {
        const nombreSeguro = tabla.replace(/"/g, '""');

        elEditor.value =
            `SELECT * FROM "${nombreSeguro}" LIMIT 50;`;

        ejecutarConsulta();
    }
});

elBtnRecargar.addEventListener('click', () => {
    location.reload();
});

// ARRANCAR
iniciar();
