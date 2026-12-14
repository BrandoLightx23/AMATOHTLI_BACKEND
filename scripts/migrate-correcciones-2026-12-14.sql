-- Correcciones curadas verificadas 2026-12-14 (auditoría traslape Byte).
-- Idempotente y reversible: respaldo en objetos_respaldo_correcciones_20261214.
-- El overlay lib/corrections.js es la garantía frente a resincronización;
-- esta migración deja la BD consistente con él.
BEGIN;
ALTER TABLE objetos ADD COLUMN IF NOT EXISTS excluido BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS objetos_respaldo_correcciones_20261214 AS
  SELECT * FROM objetos WHERE false;
INSERT INTO objetos_respaldo_correcciones_20261214
  SELECT * FROM objetos
  WHERE numero_inventario IN ('2025.614', '2025.616', '2025.336', '2025.921', '2025.924', '2025.267', '2025.728', '2025.926', '2025.927', '2025.1225', '2025.1402', '2025.1191', '2025.1196', '2025.1197', '2025.1208', '2025.1210', '2025.1211', '2025.1219', '2025.1220', '2025.1223', '2025.1224', '2025.1228', '2025.1231', '2025.462', '2025.618', '2025.622', '2025.623', '2025.624', '2025.625', '2025.627', '2025.628', '2025.631', '2025.632', '2025.633', '2025.634', '2025.635', '2025.653')
    AND NOT EXISTS (SELECT 1 FROM objetos_respaldo_correcciones_20261214 r WHERE r.id = objetos.id);
UPDATE objetos SET fecha = '2300 a. C. – 2000 a. C.' WHERE numero_inventario = '2025.614'; -- Museum Rietberg Datierung 2300-2000 v. Chr.
UPDATE objetos SET fecha = '2300 a. C. – 2000 a. C.' WHERE numero_inventario = '2025.616'; -- Museum Rietberg Datierung 2300-2000 v. Chr.
UPDATE objetos SET excluido = true WHERE numero_inventario = '2025.336'; -- Wikidata Q140161340; cultura Kuba, RD Congo
UPDATE objetos SET fecha = '750 d. C. – 1532 d. C.', estilo_cultura = 'Cultura Sicán' WHERE numero_inventario = '2025.921'; -- Wikidata Q140161901 P571/P2596
UPDATE objetos SET fecha = '750 d. C. – 1532 d. C.', estilo_cultura = 'Cultura Sicán' WHERE numero_inventario = '2025.924'; -- Wikidata Q140161904 P571/P2596
UPDATE objetos SET estilo_cultura = 'Cultura Valdivia' WHERE numero_inventario = '2025.267'; -- Wikidata Q140161264 P2596
UPDATE objetos SET estilo_cultura = 'Michoacán' WHERE numero_inventario = '2025.728'; -- Wikidata Q140161784 P2596
UPDATE objetos SET fecha = '1350 d. C. – 1521 d. C.' WHERE numero_inventario = '2025.926'; -- Wikidata Q140161907 P571 (1350–1521)
UPDATE objetos SET fecha = '1350 d. C. – 1521 d. C.' WHERE numero_inventario = '2025.927'; -- Wikidata Q140161908 P571 (1350–1521)
UPDATE objetos SET fecha = 'alrededor de 700 – 200 a. C. / 100 – 800 d. C.' WHERE numero_inventario = '2025.1225'; -- Museum Rietberg: dos dataciones según atribución Paracas/Moche (Q140161978)
UPDATE objetos SET fecha = 'alrededor de 700 – 200 a. C. / 100 – 800 d. C.' WHERE numero_inventario = '2025.1402'; -- Museum Rietberg: dos dataciones según atribución Paracas/Moche (Q140162026)
UPDATE objetos SET fecha = '100 a. C. – 1 d. C.' WHERE numero_inventario = '2025.1191'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Periodo Intermedio Temprano, ca. 200 a. C. – 600 d. C. / Horizonte Medio, ca. 600 d. C. – 1000 d. C.' WHERE numero_inventario = '2025.1196'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Horizonte Medio, ca. 600 d. C. – 1000 d. C.' WHERE numero_inventario = '2025.1197'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Horizonte Tardío, ca. 1438 d. C. – 1533 d. C.' WHERE numero_inventario = '2025.1208'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Periodo Intermedio Temprano, primera mitad del primer milenio' WHERE numero_inventario = '2025.1210'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Periodo Intermedio Temprano, ca. 200 a. C. – 600 d. C.' WHERE numero_inventario = '2025.1211'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Periodo Intermedio Temprano, ca. 200 a. C. – 600 d. C.' WHERE numero_inventario = '2025.1219'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Periodo Intermedio Temprano, ca. 200 a. C. – 600 d. C.' WHERE numero_inventario = '2025.1220'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Horizonte Medio, ca. 500 d. C. – 1000 d. C.' WHERE numero_inventario = '2025.1223'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Horizonte Medio, ca. 500 d. C. – 1000 d. C.' WHERE numero_inventario = '2025.1224'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Periodo Intermedio Tardío, 1000 d. C. – 1470 d. C.' WHERE numero_inventario = '2025.1228'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'Horizonte Tardío, ca. 1438 d. C. – 1533 d. C.' WHERE numero_inventario = '2025.1231'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'alrededor de 100 a. C. – 400 d. C.' WHERE numero_inventario = '2025.462'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'alrededor de 3000 a. C.' WHERE numero_inventario = '2025.618'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.622'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.623'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.624'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.625'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.627'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.628'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.631'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.632'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.633'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.634'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = 'siglo XIV d. C.' WHERE numero_inventario = '2025.635'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
UPDATE objetos SET fecha = '3000 a. C.' WHERE numero_inventario = '2025.653'; -- Museum Rietberg, Datierung de la ficha (fecha recuperada, auditoría Byte 2026-12-14)
COMMIT;
