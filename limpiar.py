import os
import sqlite3

DB_ORIGINAL = "odoo.sqlite"
DB_OPTIMIZADA = "odoo_ligera.sqlite"

if os.path.exists(DB_OPTIMIZADA):
    os.remove(DB_OPTIMIZADA)

conn = sqlite3.connect(DB_ORIGINAL)
cursor = conn.cursor()

# Obtener todas las tablas
cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
tablas = [row[0] for row in cursor.fetchall()]

tablas_con_datos = []
for t in tablas:
    # Ignorar tablas internas pesadas de vistas/traducción/logs de Odoo
    if t.startswith(("ir_", "mail_", "bus_", "base_", "web_")):
        continue
    cursor.execute(f'SELECT COUNT(*) FROM "{t}"')
    cantidad = cursor.fetchone()[0]
    if cantidad > 0:
        tablas_con_datos.append((t, cantidad))

print(f"De {len(tablas)} tablas, solo {len(tablas_con_datos)} tienen datos útiles.")

# Copiar solo las tablas con datos a la nueva BD
cursor.execute(f"ATTACH DATABASE '{DB_OPTIMIZADA}' AS nueva;")
for t, _ in tablas_con_datos:
    cursor.execute(f'CREATE TABLE nueva."{t}" AS SELECT * FROM main."{t}";')

conn.commit()
conn.close()

# Compactar
conn_nueva = sqlite3.connect(DB_OPTIMIZADA)
conn_nueva.execute("VACUUM;")
conn_nueva.close()

peso_mb = os.path.getsize(DB_OPTIMIZADA) / (1024 * 1024)
print(f"¡Listo! Nuevo archivo '{DB_OPTIMIZADA}' generado: {peso_mb:.2f} MB")
