
import re

ENTRADA = "odoo_pruebas.sql"
SALIDA = "odoo_pruebas_limpio.sql"


def decodificar_copy(valor):
    if valor == r"\N":
        return None

    resultado = []
    i = 0

    escapes = {
        "b": "\b", "f": "\f", "n": "\n",
        "r": "\r", "t": "\t", "v": "\v",
        "\\": "\\"
    }

    while i < len(valor):
        if valor[i] == "\\" and i + 1 < len(valor):
            siguiente = valor[i + 1]

            if siguiente in escapes:
                resultado.append(escapes[siguiente])
                i += 2
                continue

            if siguiente in "01234567":
                j = i + 1
                while j < min(i + 4, len(valor)) and valor[j] in "01234567":
                    j += 1
                resultado.append(chr(int(valor[i+1:j], 8)))
                i = j
                continue

            if siguiente == "x":
                j = i + 2
                while j < min(i + 4, len(valor)) and valor[j] in "0123456789abcdefABCDEF":
                    j += 1
                if j > i + 2:
                    resultado.append(chr(int(valor[i+2:j], 16)))
                    i = j
                    continue

            resultado.append(siguiente)
            i += 2
        else:
            resultado.append(valor[i])
            i += 1

    return "".join(resultado)


def sql_literal(valor):
    if valor is None:
        return "NULL"

    return "'" + valor.replace("'", "''") + "'"


def eliminar_indices_trgm(sql):
    patron = re.compile(
        r'CREATE\s+(?:UNIQUE\s+)?INDEX\b.*?;',
        re.I | re.S
    )

    def filtrar(match):
        sentencia = match.group(0)

        if re.search(
            r'\b(?:gin_trgm_ops|gist_trgm_ops)\b',
            sentencia,
            re.I
        ):
            return ""

        return sentencia

    return patron.sub(filtrar, sql)


def convertir():
    with open(ENTRADA, "r", encoding="utf-8") as f:
        lineas = f.readlines()

    salida = []
    tabla = None
    columnas = []
    filas = []

    for linea in lineas:
        linea = linea.rstrip("\r\n")

        if tabla is None:
            match = re.match(
                r'^COPY\s+(.+?)\s+\((.*?)\)\s+FROM stdin;$',
                linea
            )

            if match:
                tabla = match.group(1)
                columnas = [
                    c.strip() for c in match.group(2).split(",")
                ]
                filas = []
                continue

            if linea.startswith("\\"):
                continue

            if re.match(r'^\s*CREATE EXTENSION\b', linea, re.I):
                continue

            if re.match(r'^\s*COMMENT ON EXTENSION\b', linea, re.I):
                continue

            salida.append(linea)

        else:
            if linea == r"\.":
                if filas:
                    salida.append(
                        f"INSERT INTO {tabla} "
                        f"({', '.join(columnas)}) VALUES"
                    )

                    valores_sql = []

                    for fila in filas:
                        valores = fila.split("\t")

                        if len(valores) != len(columnas):
                            raise ValueError(
                                f"Error de columnas en {tabla}: "
                                f"{len(valores)} valores, "
                                f"{len(columnas)} columnas"
                            )

                        valores_sql.append(
                            "(" + ", ".join(
                                sql_literal(decodificar_copy(v))
                                for v in valores
                            ) + ")"
                        )

                    salida.append(",\n".join(valores_sql) + ";")

                tabla = None
                columnas = []
                filas = []
            else:
                filas.append(linea)

    if tabla:
        raise ValueError(f"COPY sin terminar: {tabla}")

    sql = "\n".join(salida)

    # Eliminar índices que requieren pg_trgm
    sql = eliminar_indices_trgm(sql)

    with open(SALIDA, "w", encoding="utf-8") as f:
        f.write(sql)

    print("Conversión terminada:", SALIDA)


if __name__ == "__main__":
    convertir()
