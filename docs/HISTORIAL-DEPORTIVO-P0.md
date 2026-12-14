# Historial deportivo privado · fase 1

Este paquete agrega el repositorio y su contrato, **no un nuevo endpoint ni una autorización de producción**. No se conecta a la base de producción, no importa entrenamientos reales y no cambia la autenticación actual. Las pruebas usan observaciones inventadas en PostgreSQL efímero.

- La identidad del atleta la devuelve exclusivamente el verificador de sesión del servidor. Ni el navegador puede indicar otro atleta, ni puede enviar sus propios datos como si los hubiera entregado el proveedor.
- La tabla de historial no almacena rutas, nombre de sesión, muestras biométricas ni payloads originales; solo hora, disciplina, duración, distancia y procedencia. Los ID de proveedor quedan en una tabla privada y no se devuelven en el listado.
- Un ID estable del proveedor es idempotente. Dos fuentes con atleta, disciplina y hora UTC exacta coincidentes comparten un registro y conservan ambos identificadores. Intervals.icu tiene preferencia; Strava puede completar valores faltantes, no sustituir valores válidos de Intervals.icu.
- No se fusionan registros por cercanía de hora o por parecido de nombre. Las discrepancias entre proveedores quedan para una revisión posterior. Si la fuente corrige la hora de un ID ya visto, se conserva la hora canónica de la primera captura en esta versión.
- Sin permisos abiertos por defecto. Seguridad a nivel de fila habilitada y forzada; la conexión de CI es efímera. El despliegue real necesita verificar identidad, asignación de atleta, rol mínimo, límites de fuente y continuidad tras recarga. No reutilizar credenciales de administración ni recursos de ATLAS.
- Puerta de salida: probar en QA inicio de sesión válido e inválido, permisos cruzados, segunda sincronización del mismo entrenamiento y lectura desde una nueva sesión. Solo después probar una actividad real, con la autorización específica aplicable y sin publicarla en logs, GitHub ni vistas compartidas.
