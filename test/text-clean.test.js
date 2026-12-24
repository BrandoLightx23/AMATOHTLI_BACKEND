'use strict';
const test=require('node:test');const assert=require('node:assert');
const {isSentinel,decodeEntities,cleanDisplayText,trimDateFromTitle,isPhraseType}=require('../lib/text-clean');
const {localizeTitle,localizeDateText}=require('../lib/localize');
test('centinelas y entidades',()=>{assert.ok(isSentinel('N/A'));assert.ok(isSentinel('null'));assert.equal(decodeEntities('Thames &amp; Hudson'),'Thames & Hudson');assert.equal(cleanDisplayText('CerÃ¡mica'),'Cerámica');assert.equal(localizeTitle('null','es'),'Sin título');assert.equal(localizeDateText('N/A','es'),'');});
test('códigos foto y fecha en título',()=>{assert.equal(localizeTitle('Figura de cama DP 13314 016','es'),'Figura de cama');assert.match(localizeTitle('Chair Seat MET TR.165.67.2011 a','en'),/Chair/);assert.equal(trimDateFromTitle('Pachacamac, fragmentos textiles, 600 800 ca. 01',true),'Pachacamac, fragmentos textiles');assert.equal(trimDateFromTitle('Vasija 600 900 d. C.',false),'Vasija 600 900 d. C.');});
test('tipo frase',()=>{assert.ok(isPhraseType('los detalles fueron trabajados de forma gratuita mientras la hoja descansaba.'));assert.ok(!isPhraseType('Joyería'));});
