# 🌿 FoodTrace

Diario nutricional personal para registrar comidas y cenas, conservar recetas y analizar hábitos alimentarios.

**Aplicación:** [Abrir FoodTrace](https://foodtrace-daniel-castillas-projects.vercel.app)

## 1. Objetivo y alcance

Registrar recomendaciones nutricionales, planificar platos y confirmar qué se ha consumido realmente. La aplicación está orientada al uso diario desde el móvil, aunque también funciona desde un ordenador.

### Funcionalidades

- Inicio: platos consumidos hoy, calorías registradas y recomendaciones pendientes.
- Diario: búsqueda por nombre, filtrado por estado, edición y eliminación.
- Registro: fecha, comida o cena, ingredientes, cantidades, receta, calorías, proteínas, hidratos, grasas, saturadas, fibra y grupos alimentarios.
- Estados: recomendada, planificada y consumida.
- Estadísticas: últimos 7, 30 o 90 días; número de platos consumidos, media calórica de registros con datos y frecuencia por grupo alimentario.
- Autenticación con Google y cierre de sesión.
- Interfaz responsive e instalación como PWA.

Las recomendaciones se introducen manualmente. No existe actualmente una integración automática con ChatGPT ni un motor de cálculo nutricional externo. Las calorías totales se suman automáticamente si no se indican y todos los ingredientes tienen calorías informadas.

## 2. Arquitectura de alto nivel

Arquitectura serverless basada en Backend as a Service (BaaS). Vercel sirve el frontend estático y Supabase proporciona autenticación, API de datos y persistencia. No hay un servidor de aplicación propio.

```mermaid
flowchart TB
    U["Usuario · PC / móvil / PWA"]
    GH["GitHub · repositorio main"]
    subgraph V["Vercel · alojamiento estático"]
        WEB["FoodTrace · HTML / CSS / JavaScript"]
        PWA["Manifest + Service Worker"]
        WEB --- PWA
    end
    subgraph S["Supabase · Backend as a Service"]
        AUTH["Supabase Auth · OAuth 2.0 / PKCE"]
        API["Data API · PostgREST"]
        DB[("PostgreSQL · public.meals · RLS")]
        API --> DB
    end
    G["Google Identity · proveedor externo"]
    CDN["esm.sh · SDK Supabase JS"]
    U -->|HTTPS| WEB
    GH -->|Código para despliegue| V
    WEB -->|Carga SDK| CDN
    WEB <-->|Sesión / JWT| AUTH
    AUTH <-->|OAuth / callback| G
    WEB <-->|HTTPS · CRUD con JWT| API
```

El SDK se ejecuta en el navegador; el acceso a datos se realiza directamente contra la Data API de Supabase. Los cálculos de estadísticas y filtros se ejecutan en el cliente.

## 3. Stack tecnológico

| Capa | Tecnología | Responsabilidad |
| --- | --- | --- |
| Frontend | HTML5, CSS3, JavaScript ES modules | SPA, navegación, formularios, visualización |
| Cliente BaaS | @supabase/supabase-js 2.49.4, vía esm.sh | Autenticación y acceso a datos |
| Identidad | Google OAuth 2.0 + Supabase Auth (PKCE) | Inicio de sesión y gestión de sesión |
| API | Supabase Data API / PostgREST | Operaciones CRUD |
| Persistencia | PostgreSQL + JSONB | Registro de platos e ingredientes |
| Seguridad | PostgreSQL Row Level Security | Aislamiento de registros por usuario |
| Hosting | Vercel | Publicación HTTPS del frontend |
| PWA | Web App Manifest y Service Worker | Instalación y aviso sin conexión |
| Código fuente | GitHub | Control de versiones |

## 4. Flujos principales

### Autenticación

```mermaid
sequenceDiagram
    actor U as Usuario
    participant F as FoodTrace
    participant S as Supabase Auth
    participant G as Google
    U->>F: Continuar con Google
    F->>S: signInWithOAuth (PKCE)
    S-->>U: Redirección a Google
    U->>G: Autenticación y consentimiento
    G-->>S: Callback OAuth
    S-->>F: Redirección con código
    F->>S: Intercambio de código mediante SDK
    S-->>F: Sesión y tokens
    F->>F: Mostrar diario y cargar registros
```

### Registro y consulta

```mermaid
sequenceDiagram
    actor U as Usuario
    participant F as FoodTrace
    participant A as Supabase Data API
    participant D as PostgreSQL
    U->>F: Guardar plato
    F->>F: Validar y preparar datos
    F->>A: INSERT o UPDATE con JWT
    A->>D: Aplicar política RLS y persistir
    D-->>A: Resultado
    A-->>F: Confirmación
    F->>A: Consultar registros paginados
    A-->>F: Registros autorizados
    F->>F: Actualizar diario y estadísticas
```

## 5. Modelo de datos

```mermaid
erDiagram
    AUTH_USERS ||--o{ MEALS : posee
    MEALS {
        uuid id PK
        uuid user_id
        text title
        date meal_date
        text meal_type
        text status
        text recipe
        jsonb ingredients
        numeric kcal
        numeric protein_g
        numeric carbs_g
        numeric fat_g
        numeric saturated_g
        numeric fiber_g
        text_array groups
        timestamptz created_at
    }
```

Relación lógica de propiedad entre usuario autenticado y platos. Los ingredientes se almacenan embebidos en JSONB, no en una tabla independiente.

| Campo | Descripción |
| --- | --- |
| id | UUID generado automáticamente |
| user_id | Propietario; valor por defecto auth.uid() |
| title, meal_date | Nombre y fecha del plato |
| meal_type | comida o cena |
| status | recomendada, planificada o consumida |
| recipe | Instrucciones de preparación |
| ingredients | Array JSONB de objetos name, quantity, kcal |
| kcal | Energía estimada por persona |
| protein_g, carbs_g, fat_g | Macronutrientes en gramos |
| saturated_g, fiber_g | Grasas saturadas y fibra en gramos |
| groups | Array de grupos alimentarios |
| created_at | Fecha y hora de creación |

Los valores nutricionales pueden ser nulos cuando se desconocen.

## 6. Seguridad y privacidad

- El frontend usa una clave publicable de Supabase, no una clave de servicio privilegiada.
- La política PostgreSQL `own_meals` para el rol `authenticated` aplica a todas las operaciones y comprueba `auth.uid() = user_id` tanto en USING como en WITH CHECK.
- La autorización debe mantenerse en la base de datos, no únicamente en la interfaz.
- El secreto OAuth de Google debe mantenerse en Supabase; nunca incluirlo en GitHub.
- Los datos de comidas son privados por usuario. No publicar registros reales ni tokens en incidencias o documentación.

## 7. Estructura del proyecto

```text
foodtrace/
├── index.html              # SPA, estilos y lógica JavaScript
├── manifest.webmanifest    # Metadatos de instalación PWA
├── sw.js                   # Service Worker y aviso offline
├── icon.svg                # Icono de aplicación
└── README.md               # Documentación
```

No requiere compilación ni dependencias npm para servir el frontend actual. El SDK se carga desde CDN.

## 8. Ejecución y despliegue

Para inspeccionar la interfaz localmente:

```bash
git clone https://github.com/danielcastilla/foodtrace.git
cd foodtrace
python -m http.server 8080
```

Abrir http://localhost:8080. El código actual fija la redirección OAuth al dominio de producción; el login local completo requiere adaptar redirectTo y autorizar localhost en Supabase. No utilizar el entorno de producción para pruebas destructivas.

En Vercel, importar el repositorio y publicar la raíz como sitio estático, sin comando de compilación. Para replicar el backend en otro entorno, crear la tabla meals, configurar sus políticas RLS, habilitar Google como proveedor y actualizar la URL y clave publicable del cliente.

### Configuración OAuth

- Google Cloud: cliente OAuth de tipo aplicación web, con la URI de callback de Supabase autorizada.
- Callback de Supabase: `https://<project-ref>.supabase.co/auth/v1/callback`.
- Supabase Auth: habilitar Google, configurar credenciales y autorizar el dominio de FoodTrace en Redirect URLs.
- Frontend: configurar redirectTo con la URL del entorno correspondiente.

## 9. PWA y limitaciones

El manifest define display standalone y scope /. El Service Worker utiliza la red para las navegaciones y muestra un aviso cuando no hay conexión. No hay persistencia offline de platos ni sincronización diferida.

Incidencia conocida: el inicio de sesión con Google funciona desde ordenador, pero se ha observado un bloqueo durante OAuth desde Chrome en Android, tanto en navegador como en PWA. El inicio de sesión directo en Google funciona. Los logs de Supabase muestran redirecciones iniciales correctas sin callback posterior en los intentos examinados. La causa exacta sigue pendiente de diagnóstico.

## 10. Evolución propuesta

- Importación estructurada de recomendaciones de ChatGPT.
- API o integración segura para registrar platos desde asistentes.
- Exportación CSV/JSON y análisis de tendencias nutricionales.
- Separación de módulos frontend y configuración por entorno.
- Migraciones SQL versionadas, pruebas automatizadas y observabilidad.
- Mejora del flujo OAuth móvil y validación de instalación PWA.

---

Documentación de la implementación actual; las propuestas de evolución no representan funcionalidades ya disponibles.
