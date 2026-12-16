# Lambda remesas (Poseidon)

API HTTP de **remesas**: la carga que se transporta (producto, cantidad, remitente, destinatario, póliza y pactos de
cargue y descargue). Cada remesa tiene un **consecutivo** (prefijo de la empresa + número), puede pertenecer a un viaje,
se **radica** ante el RNDC (proceso 3) y se **cumple** (proceso 5). Función `poseidon-remesas-prod`, handler
`index.handler`, detrás de la API existente `poseidon-api-prod` con el autorizador JWT de Cognito. **Autocontenida**.
**Publica en SQS** (cola del RNDC).

## Endpoints
| Método y ruta | Rol | Notas |
|---|---|---|
| `GET /v1/remesas` | consulta | resumen (sin `extra` ni `poliza`); `pageSize` y `pageNumber` obligatorios; filtros `estado`, `viajeId`, `clienteId`, `consecutivo`, `radicado`, `desde`, `hasta` |
| `POST /v1/remesas` | despachador | exige `Idempotency-Key`; nace en `BORRADOR` con su consecutivo |
| `GET /v1/remesas/{id}` | consulta | detalle con su cumplido (o `null`) |
| `PUT /v1/remesas/{id}` | despachador | solo en `BORRADOR` o `RECHAZADO`; vuelve a `BORRADOR` |
| `POST /v1/remesas/{id}/radicar` | despachador | **asíncrono (202)**: encola la radicación; solo desde `BORRADOR` |
| `POST /v1/remesas/{id}/cumplido` | despachador | **asíncrono (202)**: guarda y encola el cumplido; solo con la remesa `RADICADO` |

No hay borrado. Contrato completo en `swagger.yaml` (OpenAPI 3.0.3).

## Estados de la remesa
`BORRADOR` → (radicar) `EN_COLA` → `RADICADO` (o `RECHAZADO`, que se corrige con `PUT` y se vuelve a radicar); `ANULADO`.
El resultado de cada trabajo se consulta con `GET /v1/jobs/{id}`.

## Reglas a tener en cuenta
- **Pactos por defecto:** si la remesa no trae `pactoCargue` o `pactoDescargue`, se toman de los parámetros vigentes
  `horas_pacto_cargue_default` y `horas_pacto_descargue_default` (valor `{"horas": n, "minutos": n}`). Sin ellos y sin el
  pacto en la remesa, crear falla con 422.
- **Cumplido:** los **seis tiempos** son obligatorios; `SUSPENSION` exige `motivoSuspension` del catálogo;
  `DIFERENCIA_CANTIDAD` corresponde exactamente cuando la cantidad entregada difiere de la cargada.
- **Partes:** remitente, destinatario y propietario de la carga necesitan tercero y sede **activos**, y la sede debe
  pertenecer a ese tercero.
- **Catálogos:** `naturalezaCarga`, `empaque` y `unidadMedida` son alias; mientras los catálogos estén vacíos, crear da 400.
- Radicar y cumplir exigen fila activa en `tenant_rndc_config` (si no, 422) y el **worker** desplegado y activo.
- El mensaje de 404 dice "Remesa no encontrado", tal cual viene en el código entregado.

## Qué necesita en AWS
- Variable `RNDC_QUEUE_URL` y permiso `sqs:SendMessage` sobre la cola: los define el template a partir de `QueueName`
  (por defecto `poseidon-rndc-queue`, que **debe existir**).

## Estructura
```
remesas/
├── template.yaml        SAM: función, rol, logs, integración, 6 rutas en la API EXISTENTE y permiso SQS
├── samconfig.toml       parámetros de despliegue
├── swagger.yaml         CONTRATO OpenAPI (mantener al día)
├── package.json  tsconfig.json
├── postman/             colección y environment de pruebas
└── src/
    ├── handler/         index.ts (entrada) y controller.ts (RUTAS: aquí se agregan endpoints)
    ├── core/            remesas/service.ts (reglas y esquemas), rndc/ (armado de datos RNDC), parametros/, shared/
    ├── db/  aws/  api/shared/
```

## Despliegue
Requisitos: Node >= 20, **SAM CLI >= 1.175** (`nodejs22.x`), permisos de CloudFormation, Lambda, IAM, API Gateway,
Logs y S3, y la cola SQS creada.
```bash
cd lambdas-fuentes/remesas
npm install
sam validate --lint
sam build          # compila src/ con esbuild en cada despliegue
sam deploy         # muestra el changeset y pide confirmación
```

## Agregar un endpoint
1. Regla en `src/core/remesas/service.ts` (validaciones con zod).
2. Ruta en `routes` de `src/handler/controller.ts` (`{ method, path, rol, idempotent?, handle }`).
3. **Agregar la ruta en `template.yaml`** (recurso `AWS::ApiGatewayV2::Route`, explícita por método; no usar `ANY`:
   una ruta `ANY` con JWT atrapa el `OPTIONS` del preflight CORS y responde 401).
4. **Actualizar `swagger.yaml`**.
5. `npm run build`, luego `sam build && sam deploy`.

## Probar con Postman
Importar `postman/poseidon-remesas.postman_collection.json` y `postman/poseidon.postman_environment.json`. El token
(ID token de Cognito) se obtiene con <https://github.com/fernandoaguilar852/toool-token-poseidon>
(`node token.mjs <email> --refresh`); pegar el *refresh token* en `refreshToken`. Las peticiones 3, 6 y 7 son plantillas:
hay que completar ids reales y alias de catálogo. **Los tokens son credenciales: no compartirlos ni subirlos al
repositorio.**

## Notas
- **Código recuperado** del source map del bundle entregado. El bundle compilado desde `src/` responde igual que el
  original (31 casos contra la BD real, sin escrituras). No venían los archivos de **tipos** (`model.ts`, `schema.ts`):
  `src/db/schema.ts` es un reemplazo mínimo y no hay chequeo con `tsc`. El archivo `src/core/rndc/tercero.ts` no estaba
  en el source map de esta lambda y se tomó del de `rndc-worker` (mismo commit de la entrega).
- Cada lambda lleva su copia de `api/ core/ db/ aws/`; considerar un paquete compartido más adelante.
