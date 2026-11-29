'use strict';

// Limpia los valores de `objetos.estilo_cultura` para que el filtro de
// culturas del front no muestre variantes del mismo valor
// ("Colima" / "Colima (?)", "Cultura chancay" / "Cultura Chancay", ...).
//
// Uso (desde backend/):
//   node scripts/normalize-culturas.js          -> dry-run, solo muestra el mapeo
//   node scripts/normalize-culturas.js --apply  -> aplica los UPDATE

const pool = require('../config/db');
const { normalizeCulture } = require('../lib/cultures');

(async () => {
  const apply = process.argv.includes('--apply');
  const { rows } = await pool.query(
    `SELECT estilo_cultura, COUNT(*)::int AS total
       FROM objetos
      WHERE estilo_cultura IS NOT NULL AND estilo_cultura <> ''
      GROUP BY estilo_cultura
      ORDER BY total DESC`
  );

  let cambios = 0;
  let piezas = 0;
  for (const r of rows) {
    const nuevo = normalizeCulture(r.estilo_cultura);
    if (nuevo !== r.estilo_cultura) {
      cambios += 1;
      piezas += r.total;
      console.log(`${JSON.stringify(r.estilo_cultura)} (${r.total}) -> ${JSON.stringify(nuevo)}`);
      if (apply) {
        await pool.query(
          'UPDATE objetos SET estilo_cultura = $1 WHERE estilo_cultura = $2',
          [nuevo, r.estilo_cultura]
        );
      }
    }
  }

  console.log(
    apply
      ? `Listo: ${cambios} valores actualizados (${piezas} piezas).`
      : `Dry-run: ${cambios} valores cambiarían (${piezas} piezas). Corre con --apply para aplicar.`
  );
  await pool.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
