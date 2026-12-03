# Guía definitiva de pruebas manuales

Guía para revisar funcionalmente el ecosistema Hypermercado Superior antes del despliegue de staging.

## Reglas generales

Ejecutar únicamente en un entorno local o staging aislado. Usar datos sintéticos y nunca producción.

No ejecutar `clear`, `clear:seed`, migraciones, restauraciones ni operaciones de limpieza sobre una base importante. No registrar JWT, cookies completas, contraseñas, URI ni tokens.

Estados de cada caso:

- **Implementado y verificable:** existe código y contrato suficiente para probarlo.
- **Parcialmente implementado:** existe una parte funcional, pero faltan escenarios o integración.
- **No implementado:** el diseño existe, pero no hay flujo ejecutable.
- **Pendiente de verificar:** requiere comprobación visual, de datos o de logs.

Registrar para cada caso: ID, fecha, aplicación, navegador, usuario sintético, resultado (`PASS`, `FAIL` o `BLOCKED`), URL, descripción, captura y mensaje visible.

## Sesión 0 — Preparación segura

URLs locales documentadas:

| Aplicación | URL |
|---|---|
| API | `http://localhost:3000` |
| Storefront Angular | `http://localhost:4200` |
| Storefront Next.js | `http://localhost:3001` |
| Dashboard | `http://localhost:4201` |

Preparar únicamente cliente, administrador, productos, dirección y stock sintéticos. Tener un producto con stock suficiente, uno con stock bajo, uno agotado y uno con oferta. Las pruebas que crean, actualizan, bloquean, cancelan o eliminan datos son destructivas controladas y solo pueden usar esos datos.

## Sesión 1 — Disponibilidad y catálogo público

| ID | Caso | Estado | Prioridad |
|---|---|---|---|
| MAN-001 | Health y readiness de API | Implementado y verificable | Crítica |
| MAN-002 | Carga de las tres aplicaciones | Implementado y verificable | Crítica |
| MAN-003 | Catálogo inicial | Implementado y verificable | Alta |
| MAN-004 | Categorías y subcategorías | Implementado y verificable | Alta |
| MAN-005 | Búsqueda | Implementado y verificable | Alta |
| MAN-006 | Filtros, orden y paginación | Implementado y verificable | Media |
| MAN-007 | Detalle de producto | Implementado y verificable | Alta |
| MAN-008 | Ofertas y descuentos | Parcialmente implementado | Alta |

Procedimiento:

1. Abrir `/health` y `/ready` de la API.
2. Abrir y recargar Angular, Next.js y Dashboard.
3. En ambos storefronts, navegar por catálogo, categorías, subcategorías, búsqueda, filtros, orden y paginación.
4. Abrir productos válidos e inexistentes.
5. Abrir ofertas y comparar precio original, final y descuento.

Resultado esperado: aplicaciones cargadas, rutas controladas, filtros coherentes, imágenes visibles y datos equivalentes entre storefronts. Revisar visualmente pantallas en blanco, imágenes rotas, `NaN`, errores técnicos y filtros perdidos. Para confirmar disponibilidad, precios, ofertas y errores HTTP, consultar API, datos aislados o logs sanitizados; la apariencia por sí sola no basta.

## Sesión 2 — Registro y autenticación

| ID | Caso | Estado | Prioridad |
|---|---|---|---|
| MAN-009 | Registro válido | Implementado y verificable | Crítica |
| MAN-010 | Validaciones de registro | Implementado y verificable | Alta |
| MAN-011 | Login válido | Implementado y verificable | Crítica |
| MAN-012 | Login inválido | Implementado y verificable | Alta |
| MAN-013 | Logout | Implementado y verificable | Alta |
| MAN-014 | Protección de rutas anónimas | Implementado y verificable | Crítica |

Procedimiento:

1. Registrar un cliente sintético con email no utilizado.
2. Probar campos vacíos, email inválido, contraseña inválida y email duplicado.
3. Iniciar sesión en Angular y Next.js, recargar y abrir perfil, carrito, direcciones, pedidos y checkout.
4. Cerrar sesión e intentar volver a las rutas protegidas, incluida la navegación atrás.

Resultado esperado: validaciones claras, login permitido solo con credenciales válidas, logout efectivo y redirección de anónimos a login. No debe emitirse cookie o JWT ante login rechazado. Verificar respuestas HTTP y ausencia de secretos sin copiar tokens.

## Sesión 3 — Bloqueo y desbloqueo

| ID | Caso | Estado | Prioridad |
|---|---|---|---|
| MAN-015 | Cliente `active` puede iniciar sesión | Implementado y verificable | Crítica |
| MAN-016 | Bloquear cliente desde Dashboard | Implementado y verificable | Crítica |
| MAN-017 | Cliente `blocked` no puede iniciar sesión | Implementado y verificable | Crítica |
| MAN-018 | Token existente después del bloqueo | Implementado y verificable | Crítica |
| MAN-019 | Comportamiento después del desbloqueo | Implementado y verificable | Alta |

Procedimiento:

1. Confirmar que el cliente sintético está `active` y probar login.
2. Desde Dashboard, cambiarlo a `blocked` y recargar.
3. Cerrar sesiones e intentar login válido en Angular y Next.js.
4. Mantener una sesión abierta, bloquear la cuenta desde otra ventana y recargar perfil, carrito y pedidos.
5. Desbloquear la cuenta y reintentar con el JWT anterior; después probar una nueva autenticación.

El middleware actual vuelve a consultar el usuario: rechaza usuarios inexistentes o `blocked`, pero permite un JWT aún válido cuando la cuenta vuelve a estar activa. Por tanto, mientras está bloqueado el token anterior debe fallar; después del desbloqueo puede volver a funcionar si no expiró. No declarar bug que el token se reactive tras desbloqueo sin contrastar este comportamiento real.

## Sesión 4 — Carrito

| ID | Caso | Estado | Prioridad |
|---|---|---|---|
| MAN-020 | Añadir producto | Implementado y verificable | Alta |
| MAN-021 | Cantidades | Implementado y verificable | Alta |
| MAN-022 | Carrito anónimo y login | Parcialmente implementado | Alta |
| MAN-023 | Aislamiento entre usuarios | Implementado y verificable | Alta |

Procedimiento:

1. Como cliente A, añadir un producto, aumentar, reducir y recargar.
2. Intentar cantidades cero, negativas y superiores al stock.
3. Probar carrito anónimo, iniciar sesión y revisar la combinación.
4. Cerrar sesión, entrar como cliente B y comprobar aislamiento.

Resultado esperado: una línea válida por producto cuando corresponda, cantidades y subtotales correctos y ningún carrito compartido. Confirmar en datos que la cantidad persistida coincide y que no se aplican incrementos duplicados.

## Sesión 5 — Perfil y direcciones

| ID | Caso | Estado | Prioridad |
|---|---|---|---|
| MAN-024 | Perfil propio | Implementado y verificable | Alta |
| MAN-025 | Direcciones | Implementado y verificable | Alta |

Editar solo campos permitidos del cliente sintético. Crear una dirección completa, marcarla predeterminada, crear otra, editar y eliminar. Recargar y repetir con otro usuario. Resultado esperado: una sola dirección predeterminada, pertenencia correcta y persistencia real.

## Sesión 6 — Checkout, pedidos e inventario actuales

| ID | Caso | Estado | Prioridad |
|---|---|---|---|
| MAN-026 | Checkout con stock válido | Parcialmente implementado | Crítica |
| MAN-027 | Reintento con idempotencia | Parcialmente implementado | Crítica |
| MAN-028 | Stock insuficiente | Implementado y verificable | Crítica |
| MAN-029 | Estados del pedido | Implementado y verificable | Alta |
| MAN-030 | Movimientos de inventario | Implementado y verificable | Alta |
| MAN-031 | Estructuras de persistencia B.9 | No verificable desde UI | Media |

B.9 implementó modelos e índices de `CheckoutOperation`, `CheckoutReservation`, `CheckoutIdempotency`, `InventoryTransition`, `operationId` y `transitionId`. No implementó checkout nuevo, locks, fencing, heartbeats, compensaciones, recuperación, reconciliación ni actualización operativa de `reservedStock`. No presentar esas capacidades como existentes.

Para MAN-026 y MAN-028 registrar antes y después:

```text
stock
reservedStock
availableStock = stock - reservedStock
cantidad del carrito
cantidad del pedido
tipo y cantidad de cada movimiento
pedido asociado
```

Con stock válido, comprobar que el pedido, el total, el inventario y los movimientos coinciden. Con stock insuficiente, comprobar que no hay venta válida, reducción de `stock`, incremento indebido de `reservedStock` ni movimiento de venta exitoso.

Para MAN-027, repetir la acción actual usando la misma idempotency key si la interfaz lo permite y verificar que no aparezcan pedidos ni movimientos duplicados. No afirmar que las nuevas estructuras ya coordinan operacionalmente el checkout.

Para MAN-029, cambiar desde Dashboard solo estados permitidos y comprobar el historial en ambas aplicaciones. Para MAN-030, comparar cada movimiento con producto, pedido, cantidad, `stock`, `reservedStock` y timestamp. MAN-031 solo puede verificarse mediante consulta administrativa de solo lectura o pruebas técnicas autorizadas, no mediante UI.

## Sesión 7 — Dashboard

| ID | Caso | Estado | Prioridad |
|---|---|---|---|
| MAN-032 | Login administrativo | Implementado y verificable | Crítica |
| MAN-033 | Protección de rutas admin | Implementado y verificable | Crítica |
| MAN-034 | Clientes y bloqueo | Implementado y verificable | Crítica |
| MAN-035 | Productos | Implementado y verificable | Alta |
| MAN-036 | Ofertas | Parcialmente implementado | Alta |
| MAN-037 | Pedidos y estados | Implementado y verificable | Alta |
| MAN-038 | Inventario y estadísticas | Implementado y verificable | Alta |
| MAN-039 | Auditoría y contacto | Parcialmente implementado | Media |

Procedimiento:

1. Intentar abrir Dashboard como anónimo y como cliente.
2. Entrar con administrador sintético.
3. Probar clientes, bloqueo, productos, ofertas, pedidos, inventario, estadísticas, auditoría y contacto usando solo datos sintéticos.
4. Recargar después de cada operación y verificar el efecto en storefront/API.

Resultado esperado: cliente rechazado, administrador permitido, cambios persistentes y datos sincronizados. Confirmar en datos que estadísticas no dupliquen pedidos y que `stock`, `reservedStock` y movimientos sigan siendo coherentes.

## Sesión 8 — Integración

| ID | Caso | Estado | Prioridad |
|---|---|---|---|
| MAN-040 | Catálogo común | Implementado y verificable | Alta |
| MAN-041 | Cuenta común | Implementado y verificable | Crítica |
| MAN-042 | Dashboard refleja storefront | Implementado y verificable | Alta |
| MAN-043 | CORS y cookies | Implementado y verificable | Crítica |

Crear o modificar datos sintéticos desde un storefront y verificarlos en el otro y en Dashboard. Comparar requests sin copiar secretos. Resultado esperado: API común, cuenta correcta, CORS sin errores y cookies con atributos coherentes con el entorno.

## Sesión 9 — Dev Tools

| ID | Caso | Estado | Prioridad |
|---|---|---|---|
| MAN-044 | Arranque y parada de procesos | Parcialmente implementado | Media |
| MAN-045 | Errores de configuración | Parcialmente implementado | Baja |

Revisar antes los cambios locales en `src/config.ts`, `src/process-manager.ts` y `test/config.test.ts`. Ejecutar solo en un entorno aislado. No limpiar repositorios, sobrescribir configuraciones, eliminar procesos ajenos ni tocar cambios locales.

## Sesión 10 — E2E como referencia

Las especificaciones Playwright existentes cubren smoke de Angular, Next.js y Dashboard, checkout, autorización, ciclo de pedidos, publicación de productos y contacto. En esta fase no se ejecuta Playwright. Los escenarios sirven como mapa, no como evidencia manual ni como prueba de checkout B.9.

## Criterios para detenerse

Detener la sesión y registrar un incidente si:

- un cliente bloqueado inicia sesión;
- un token accede mientras el usuario está bloqueado;
- un cliente accede al Dashboard;
- datos de usuarios se mezclan;
- se crean pedidos duplicados;
- `stock` o `reservedStock` cambia dos veces;
- `stock` queda negativo;
- se crea una venta sin reserva válida;
- existe movimiento sin correspondencia con pedido o transición;
- un frontend apunta a producción;
- aparece un secreto en pantalla, consola o log;
- una operación destructiva afecta datos no sintéticos.

No continuar con checkout, inventario o administración después de un fallo crítico de autenticación, autorización o integridad de datos.

## Estado Git esperado durante la revisión

Conservar los cambios locales preexistentes de API, Next.js y Dev Tools. No ejecutar commits, push, merges, cambios de rama, migraciones, despliegues, pruebas automatizadas ni Playwright durante la revisión manual.
