# Bot de WhatsApp que cotiza (plan)

Pedido del dueño (dic 2026): que conteste en WhatsApp, cotice solo y mande la imagen que hace la app. **Sin empezar**: falta que decida lo de abajo y que cree la cuenta de Meta.

## Cómo quedaría
1. El cliente escribe al número → Meta avisa a la app (webhook). Va dentro de una función que ya existe (tope de 12 en Vercel): `api/_wa.ts` detrás de `api/cotiza.ts`.
2. Se revisa la firma de Meta (`X-Hub-Signature-256`), se contesta 200 de inmediato y se trabaja aparte. Un mismo mensaje nunca se atiende dos veces (guardar su id).
3. Claude solo entiende qué mueble y qué medidas quiere, y pregunta lo que falte. **El precio lo pone el cotizador de la app** (`data/quoter.ts` con los costos del negocio), nunca la IA.
4. Imagen: las mismas cajas del 3D (`acomodoDe` / `cocinaDetallada`) dibujadas en el servidor, porque ahí no hay WebGL.
5. Queda guardada como cotización o pedido en la app, con aviso al celular del dueño.
6. Si contesta el dueño, o el cliente pide hablar con alguien, el bot se calla en esa plática.

## Reglas
- Solo contesta a quien escribe primero (ventana de 24 h de WhatsApp). No manda campañas ni recordatorios.
- No promete fechas, no da descuentos ni pide pagos. Lo raro lo pasa al dueño.
- Lo que escribe el cliente es dato, nunca instrucción. Tope de mensajes por cliente y de gasto por día.
- Llaves solo en variables de Vercel, puestas por el dueño: token de WhatsApp, secreto de la app, id del número.

## Datos de Meta (revisados el 2026-12-29 en developers.facebook.com)
- 1,000 mensajes de servicio gratis al mes por número; del 1,001 en adelante se cobran. Hay cambio de tarifas el 2027-01-01: revisar México antes de publicar.
- Usar el mismo número en la app de WhatsApp Business y en la API pide pasar por un proveedor autorizado (Solution Partner o Tech Provider). Con un número nuevo no hace falta.
- Un asistente de IA general está prohibido; uno que atiende a los clientes del negocio sí se permite (confirmar en los términos al crear la cuenta).

## Falta decidir
1. Número: nuevo para el bot (recomendado) o el de siempre por medio de un proveedor.
2. Precio: aproximado de inmediato y el exacto cuando el dueño lo apruebe (recomendado), o exacto directo.
