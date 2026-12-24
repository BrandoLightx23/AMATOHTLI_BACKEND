const express = require('express');
const router = express.Router();
const APIVIEW = require('../views/api-view');

router.get('/', APIVIEW.inicio);
router.get('/colecciones', APIVIEW.obtenerColecciones);
router.get('/objects', APIVIEW.obtenerTodos);
router.get('/filters', APIVIEW.obtenerFiltros);
router.get('/objects/anio/:year', APIVIEW.obtenerPorAnio);
router.get('/objects/desconocidos', APIVIEW.obtenerDesconocidos);
router.get('/objects/buscar', APIVIEW.buscar);
router.get('/regions', APIVIEW.regions);

module.exports = router;