# Guía rápida

Todo lo que puedes escribir aquí, y cómo. Pruébalo en esta misma nota: si la descompones, abre **Historial** o créala otra vez desde Ajustes. Mira cómo se escribe cada cosa con la **Vista código** (`⌘E`).

## Mientras escribes

Escribe el signo al inicio de una línea y luego un espacio.

| Escribe | Obtienes |
| --- | --- |
| `#` `##` `###` | Un título grande, mediano o chico |
| `[]` | Una tarea para marcar |
| `*` o `-` | Una lista |
| `1.` | Una lista numerada |
| `>` | Una lista desplegable, que se abre y se cierra |
| `"` | Una cita |
| ` ``` ` y Enter | Un bloque de código |
| `---` | Una línea divisoria |
| `/` | El menú con todo esto |
| `[[` | Un enlace a otra nota |
| `#nombre` | Una etiqueta |

## Texto

**Negrita** con `**negrita**`, *cursiva* con `*cursiva*`, ~~tachado~~ con `~~tachado~~` y `código` con un `` ` `` de cada lado.

Un [enlace](https://example.com) es `[enlace](https://example.com)`. Con el cursor fuera de él, ábrelo con ⌘ clic.

## Listas

- Uno
- Dos
  - Tab lo mete, y ⇧Tab lo saca

1. Primero
2. Segundo

- [x] Una tarea terminada
- [ ] Una pendiente: haz clic en su casilla, o presiona `⌘Enter`

> [!toggle]+ Una lista desplegable: haz clic en la flecha
> Lo de adentro va aquí.
> - Puede tener listas
> - [ ] Y tareas
> > [!toggle]- Otra más, cerrada
> > Me encontraste.

> Una cita, para lo que dijo alguien más.

## Código

Escribe el lenguaje después de los tres ` ``` ` para darle color.

```js
// Suma los precios, con impuesto
const total = (precios, impuesto = 0.16) =>
  precios.reduce((suma, precio) => suma + precio, 0) * (1 + impuesto);

console.log(`Total: ${total([120, 80])}`);
```

```python
def saludar(nombre: str) -> str:
    return f"Hola, {nombre}"
```

## Tablas

Escribe `| Nombre | Precio |` y presiona Enter. Haz clic en una celda para cambiarla. Tab pasa a la siguiente, y en la última agrega una fila.

| Fruta | Piezas |
| :--- | ---: |
| Mango | 3 |
| Papaya | 1 |

## Imágenes

Pega una, arrástrala aquí o usa el botón **+**. Se quedan dentro de la app.

## Notas que se conectan

[[Mi primera nota]] abre esa nota con ⌘ clic, o la crea. Al pie de cada nota ves cuáles enlazan a ella.

Las etiquetas como #guía juntan notas de cualquier carpeta. Están en el menú de arriba de la lista.

## Atajos

| Teclas | Qué hacen |
| --- | --- |
| `⌘N` | Nota nueva |
| `⇧⌘N` | Carpeta nueva |
| `⌘D` | Duplicar la nota |
| `⌘F` | Buscar |
| `⌘E` | Vista código o vista formato |
| `⇧⌘H` | Historial de la nota |
| `⌘Z` `⇧⌘Z` | Deshacer y rehacer, incluso después de salir |
| `⌘B` `⌘I` `⌘K` | Negrita, cursiva, enlace |
| `⌥⌘1` `⌥⌘2` `⌥⌘3` | Títulos |
| `⇧⌘L` | Tareas |
| `⌘Enter` | Marcar una tarea, abrir o cerrar una desplegable |
| `⌃⌥N` | Nota rápida, desde cualquier app |
| `⌃⌘L` | Cerrar las notas bloqueadas |
| `⇧⌘I` `⇧⌘E` | Importar y exportar |
| `⌘P` | Imprimir o guardar como PDF |
| `⇧⌘/` | Esta guía |

## Más

- **Historial**: lo que cada nota decía antes. Mueve la barra y restaura lo que quieras.
- **Bloquear**: en el menú **⋯**. La nota se cifra con tu contraseña.
- **Fijar, mover y ordenar**: clic derecho en una nota. Con el orden personalizado, arrástralas.
- **Exportar**: con o sin historial, imágenes y notas bloqueadas.
