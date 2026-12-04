# Amigo Secreto — WPF

Aplicación de escritorio para Windows creada con C# y WPF (.NET 8). Incluye una ruleta visual, revelación privada con cuenta regresiva y panel protegido para administración.

## Abrir el proyecto

1. Instala **Visual Studio 2022** con la carga de trabajo **Desarrollo de escritorio de .NET**.
2. Abre `AmigoSecretoWPF.sln`.
3. Selecciona el proyecto `AmigoSecretoWPF` como proyecto de inicio.
4. Ejecuta con `F5`.

El proyecto apunta a `net8.0-windows` y utiliza WPF. No necesita paquetes NuGet externos.

## Primer inicio

- La primera vez solicita crear una contraseña de administrador de al menos 8 caracteres.
- Después aparece la pantalla para que cada persona escriba su nombre exactamente como figura en la lista.
- La ruleta conserva visibles los 19 participantes.
- Cada participante puede completar el sorteo una sola vez.
- El resultado aparece durante 20 segundos, luego desaparece con una animación de partículas.
- Después queda habilitado el ingreso del siguiente participante.
- Al completar los 19 participantes, la sesión queda cerrada.

## Acceso del administrador

Pulsa `Ctrl + Shift + A` y escribe la contraseña configurada en el primer inicio. El panel muestra todas las asignaciones, el estado de cada participante y permite copiar la lista.

## Seguridad y persistencia

La sesión y las asignaciones se guardan en:

`%LOCALAPPDATA%\AmigoSecretoWPF\session.dat`

El archivo se protege con DPAPI de Windows para la cuenta actual. Así, cerrar y volver a abrir la aplicación no reinicia el sorteo y los participantes que ya completaron su turno no pueden volver a entrar desde la interfaz normal.

**Importante:** esta versión es local y está pensada para ejecutarse en una sola PC y una sola cuenta de Windows durante la actividad. Como cualquier aplicación local, una persona con control del equipo y permisos suficientes podría borrar sus datos o modificar el programa. Para una sesión realmente irreversible incluso frente a reinstalaciones o desde varios dispositivos, se necesitaría guardar el estado en un servidor central.

## Participantes incluidos

LILIANA, ELMER, JUNIOR, YENIFER, ELISANDRO, ADRIAN, ANTHONY, ANGELINE, YOVANA, VIANCA, CINTHIA, FABIANA, ANIEL, NICSA, ANGEL, JESUS, YANINA, DYLAN y NICOLAS.

## Regla del sorteo

La sesión inicial conserva las asignaciones entregadas para el sorteo. Esto garantiza que nadie se asigne a sí mismo y que cada destinatario aparezca exactamente una vez. La ruleta es la animación visual del resultado preasignado. Si el administrador elige **NUEVO SORTEO**, se generan parejas aleatorias distintas a las del sorteo anterior.
