
import re
import csv
import io

ARCHIVO_ENTRADA = "odoo_pruebas.sql"
ARCHIVO_SALIDA = "odoo_pglite.sql"

def escapar_identificador(nombre):
    return '"' + nombre.replace('"', '""') + '"'

def escapar_valor(valor):
    if valor == r"\N":
        return "NULL"

    valor = (
        valor.replace("\\\\", "\\")
             .replace("\\b", "\b")
             .replace("\\f", "\f")
             .replace("\\n", "\n")
             .replace("\\r", "\r")
             .replace("\\t", "\t")
             .replace("\\v", "\v")
             .replace("\\", "\\")
             .replace("'", "''")
    )

    return "'" + valor + "'"

def convertir():
    print("Leyendo dump...")

    with open(ARCHIVO_ENTRADA, "r", encoding="utf-8") as entrada:
        lineas = iter(entrada)

        with open(ARCHIVO_SALIDA, "w", encoding="utf-8", newline="\n") as salida:

            for linea in lineas:

                # Ignorar comandos exclusivos de psql
                if re.match(r"^\s*\\(restrict|unrestrict)\b", linea):
                    continue

                # Detectar bloques COPY
                match = re.match(
                    r'^COPY\s+(.+?)\s+\((.+)\)\s+FROM stdin;\s*$',
                    linea.strip()
                )

                if match:
                    tabla = match.group(1)
                    columnas = match.group(2)

                    nombres = [
                        escapar_identificador(c.strip().strip('"'))
                        for c in columnas.split(",")
                    ]

                    print(f"Convirtiendo tabla: {tabla}")

                    datos = []

                    for registro in lineas:
                        if registro.rstrip("\r\n") == r"\.":
                            break

                        # PostgreSQL COPY usa tabuladores como separadores
                        valores = next(csv.reader(
                            [registro.rstrip("\r\n")],
                            delimiter="\t",
                            quotechar=None,
                            quoting=csv.QUOTE_NONE
                        ))

                        datos.append(valores)

                    # Insertar por bloques
                    tamano_bloque = 200

                    for inicio in range(0, len(datos), tamano_bloque):
                        bloque = datos[inicio:inicio + tamano_bloque]

                        columnas_sql = ", ".join(nombres)

                        valores_sql = []

                        for fila in bloque:
                            valores_sql.append(
                                "(" + ", ".join(
                                    escapar_valor(v) for v in fila
                                ) + ")"
                            )

                        salida.write(
                            f"INSERT INTO {tabla} ({columnas_sql}) VALUES\n"
                            + ",\n".join(valores_sql)
                            + ";\n\n"
                        )

                    continue

                # Omitir otros comandos psql
                if re.match(r"^\s*\\", linea):
                    continue

                salida.write(linea)

    print(f"\nConversión terminada: {ARCHIVO_SALIDA}")

if __name__ == "__main__":
    convertir()
