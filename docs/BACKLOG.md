# Backlog Fundo San Carlos — Estado al 28/11/2026

> Documento de planificación. **No implica que el código esté implementado.**
> Equipo: **Jorge** (PO + frontend/demo), **Joel** (backend/DB/deploy), **Cristóbal** (QA/datos/docs).
> Esfuerzo: S = 2 pts, M = 3 pts, L = 5 pts.

## 1. Línea base (lo que ya está listo)

- API con 6 parámetros (pH, temperatura, RCS, UFC, conductividad, proteína), umbrales configurables y alertas por parámetro.
- Lotes dinámicos en MongoDB + `POST /api/lotes` que crea sus 6 sensores.
- Roles demo (Juan / María / Don Pedro), bandejas, panel admin, histórico y gráficos de tendencia.
- Sección 1 *Umbrales conectados* (estanques SVG con monitor pH/RCS/UFC + ⚠️) construida y validada visualmente.
- Commit remoto `ae3cc10` integrado: sensores nuevos, estanques dinámicos, simulador desactivado en Vercel.

## 2. Deuda detectada (razón de este backlog)

| # | Riesgo | Impacto |
|---|---|---|
| R1 | `package.json` quitó `mongodb-memory-server` pero `conectarDB()` sigue usándolo en local | El servidor local falla sin `.env` |
| R2 | Roles se leen del body/header/query del cliente | Cualquiera puede cambiar a admin y ver finanzas |
| R3 | Operador "Separar lote" fija `RECHAZADO` antes de que decida el administrador | El botón del admin sería cosmético; rompe el flujo |
| R4 | La notificación al admin nace al separar, no al enviar el supervisor | El admin ve o no ve según el operador, no según el flujo |
| R5 | `Enviar al Administrador` marca todas las alertas de la misma muestra | Se pierde el detalle por parámetro |
| R6 | El ⚠️ no tiene acción definida | El símbolo no cierra el ciclo |
| R7 | Sin dedupe: el simulador genera alertas cada 10 s / 60 s | Las bandejas crecen sin control |
| R8 | Tests en `Temp`, sin versionar ni en CI | No hay regresión automática |
| R9 | "Ganancias" hoy es solo valorización (no resta descarte/laboratorio) | Dashboard financiero no creíble |

> **Regla de flujo (R3 + R4):** Juan separa → `EN_REVISION` (cuarentena) → María revisa y envía → Don Pedro decide `RECHAZADO` / `LABORATORIO` / `IGNORAR`.

## 3. Sprint 1 — Cimientos y demo estable (2 semanas)

| ID | Tarea | Dueño | Esf | Depende | Definición de listo |
|---|---|---|---|---|---|
| S1-01 | Cuadrar Git: integrar `ae3cc10`, commitear Sección 1, dejar árbol limpio | Jorge | S | — | `main == origin/main`, sin conflictos |
| S1-02 | Restaurar `mongodb-memory-server`, limpiar `package.json` (espacio inicial y newline) | Joel | S | S1-01 | `npm install` + arranque sin `.env` OK |
| S1-03 | Versionar tests en `tests/`, script `npm test` y CI en GitHub Actions | Cristóbal | M | S1-02 | 3 suites pasan local y en CI |
| S1-04 | Seguridad demo: sesión por rol en servidor y protección de **todas** las rutas | Joel | L | S1-02 | Sin rol válido → 403; KPIs ocultos al cliente |
| S1-05 | Matriz visual **óptimo / atención / crítico** para pH, RCS, UFC y temperatura en cada estanque (⚠️ solo en crítico) | Jorge | M | S1-01 | Sin redibujar el estanque; colores + etiqueta por métrica |
| S1-06 | Modelo `Reporte` + API `POST/GET /api/reportes` con **upsert** por `muestra_id + parámetro` | Joel | M | S1-02 | Doble clic no duplica; roles controlados |
| S1-07 | Modal **Registrar reporte** al clicar ⚠️: estado CRÍTICO, parámetro, valor, umbral y botón *Enviar al supervisor* | Jorge | M | S1-05, S1-06 | Reporte creado y visible en la bandeja del supervisor |
| S1-08 | Doble envío bloqueado (botón deshabilitado tras envío) | Joel | S | S1-06 | No hay reportes duplicados |
| S1-09 | Casos de aceptación de las 3 escenas + checklist de demo | Cristóbal | S | — | Documento ejecutable antes de cada demo |
| S1-10 | Auditoría básica: quién cambió un umbral y quién tomó una decisión, con timestamp | Joel | M | S1-04 | Traza consultable en el historial |

## 4. Sprint 2 — Flujo Operador → Supervisor → Administrador (2 semanas)

| ID | Tarea | Dueño | Esf | Depende | Definición de listo |
|---|---|---|---|---|---|
| S2-01 | Corregir ciclo de lote: separar → `EN_REVISION`; decisión final solo del admin | Joel | L | S1-04 | Ningún lote figura rechazado antes de la decisión |
| S2-02 | Notificación al admin nace del **envío del supervisor**, no de la separación | Joel | M | S2-01 | Tarjeta admin con razón, supervisor, operador y temperatura |
| S2-03 | Supervisor: tarjetas de alerta (1 lote = 1 tarjeta) con 3 botones | Jorge + Joel | L | S1-07 | `[Ver Gráfico Afectado]` `[Ver estado del Umbral]` `[Enviar al Administrador]` funcionan por alerta |
| S2-04 | Supervisor: modal de gráfico del parámetro con el punto crítico resaltado | Jorge | M | S2-03 | Se ve el gráfico del lote afectado, no solo scroll |
| S2-05 | Operador: gráficos de pH, RCS, UFC y temperatura + historial de alertas y reportes | Jorge | M | S1-07 | Solo ve lo suyo; sin finanzas |
| S2-06 | Supervisor: gráficos en vivo + historial de alertas y reportes | Jorge | M | S2-03 | Datos reales de MongoDB |
| S2-07 | Admin: 3 decisiones (rechazar / laboratorio / ignorar) con auditoría | Joel | M | S2-02 | Cada decisión cambia el estado del lote y queda trazada |
| S2-08 | Dashboard financiero: valorización aceptada vs pérdida estimada + KPI cuadro (solo admin) | Joel + Cristóbal | M | S2-07 | Muestras, pH promedio, óptimas y valorización visibles solo para admin |
| S2-09 | Laboratorio de verdad: orden + resultado pendiente (no cierra la alerta al llamar) | Joel | M | S2-01 | Estado `LABORATORIO_PENDIENTE` con fecha y responsable |
| S2-10 | Cadena de frío acumulada: minutos sobre 6 °C por lote | Cristóbal | M | S1-03 | Métrica con test automatizado |
| S2-11 | Identificación de vaca / ordeño en el reporte (guion: *Vaca #12*) | Joel | S | S1-06 | Campo opcional persistido y visible en el reporte |
| S2-12 | Ajustar visibilidad en ambos sentidos: quitar gráficos/historial al admin, quitar KPIs a operador y supervisor | Jorge | S | S1-04 | Revisado con el checklist S1-09 |

## 5. Sprint 3 — Operación real y entrega (2 semanas)

| ID | Tarea | Dueño | Esf | Depende | Definición de listo |
|---|---|---|---|---|---|
| S3-01 | Atlas + Vercel: Network Access, `MONGODB_URI`, cron externo | Joel | L | S2-01 | Demo pública con datos persistentes |
| S3-02 | SLA y escalamiento: hora de recepción/respuesta, alertas vencidas y dedupe de bandeja | Joel + Cristóbal | M | S2-03 | La bandeja no se inunda; hay SLA visible |
| S3-03 | Notificaciones externas (email/push) al supervisor y admin | Joel | M | S3-01 | Evento disparado por el envío y por la decisión |
| S3-04 | Umbrales por lote/cliente y multi-fundo | Jorge | L | S2-05 | Config por estanque, no solo global |
| S3-05 | Contrato COLUN: precio real, penalizaciones y costo de descarte | Cristóbal | L | S2-08 | KPI financiero contrastado con el modelo actual |
| S3-06 | Reportes PDF/Excel del histórico y umbrales | Cristóbal | M | S1-03 | Descargable y probado |
| S3-07 | Manual de usuario y runbook de operación (Juan / María / Don Pedro) | Cristóbal | S | S2-07 | Documento listo para la demo final |

## 6. Orden crítico de entrega

```
S1-01 → S1-02 → S1-03 → S1-04 → S1-06 → S1-07 → S1-08
              ↘              ↘        ↘
               S1-05          S1-10    S2-01 → S2-02 → S2-07 → S2-08 → S3-05
                                          ↘ S2-03 → S2-04 → S2-06 → S3-02
                                          ↘ S2-09 → S2-10
              S1-09 → S2-05 → S2-11 → S2-12
                    ↘ S3-04
              S1-03 → S2-10 → S3-06
              S2-07 → S2-11 → S3-07
              S2-01 → S3-01 → S3-03
```

**Regla WIP:** si entra trabajo nuevo, compite contra un P0 del Sprint 1; no se mete sin sacar algo.

## 7. Decisiones pendientes (bloquean refinamiento)

1. ¿Rechazo definitivo lo decide **Don Pedro** (recomendado) o se mantiene que Juan separa = rechazado?
2. ¿El reporte es colección nueva o reutilizamos `Alerta` con `tipo: 'reporte_operador'`? (Recomendado: colección nueva + alerta derivada, con upsert.)
3. ¿Operador ve **4 gráficos** (pH, RCS, UFC, temperatura) o los **6** que ya maneja el backend?
4. ¿Conservamos **"Separar lote"** en el operador o se fusiona con *Enviar al supervisor*?
5. ¿El administrador ve **solo** su panel financiero y de alertas, o también gráficos/historial? (Recomendado: solo su panel.)

## 8. Verificación antes de cerrar cada sprint

- `node --check api/index.js` y `npm test` en verde.
- Recorrido de las 3 escenas con el checklist S1-09.
- 0 errores de consola en navegador.
- `git status` limpio; **push solo con confirmación explícita**.
- Comprobar que `.env` real nunca entra al repo (solo `.env.example`).
