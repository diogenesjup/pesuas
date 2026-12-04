/**
 * Hook after_prepare (Android): marca GPS, localização e tela em retrato como OPCIONAIS no AndroidManifest.xml.
 *
 * Por quê: a Play Console avisa que android.hardware.location.gps (vem do cordova-plugin-geolocation)
 * e android.hardware.screen.portrait (vem de Orientation=portrait) tiram o app de tablets,
 * Chromebooks e Android XR. O app continua em retrato e usando localização; só deixa de EXIGIR esses recursos.
 *
 * Feito por hook (e não por <edit-config>) porque no Appflow o edit-config roda antes do plugin
 * existir e o "Unable to graft xml" derruba o build.
 */
var fs = require('fs');
var path = require('path');

var FEATURES = [
  'android.hardware.location',
  'android.hardware.location.gps',
  'android.hardware.location.network',
  'android.hardware.screen.portrait'
];

module.exports = function (ctx) {
  var platforms = (ctx.opts && ctx.opts.platforms) || [];
  if (platforms.length && !platforms.some(function (p) { return String(p).indexOf('android') === 0; })) return;

  var file = path.join(ctx.opts.projectRoot, 'platforms', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  if (!fs.existsSync(file)) return;

  var xml = fs.readFileSync(file, 'utf8');
  FEATURES.forEach(function (name) {
    var re = new RegExp('[ \\t]*<uses-feature\\b[^>]*android:name="' + name.replace(/\./g, '\\.') + '"[^>]*/>[ \\t]*\\r?\\n?', 'g');
    xml = xml.replace(re, '');
  });
  var tags = FEATURES.map(function (name) {
    return '    <uses-feature android:name="' + name + '" android:required="false" />\n';
  }).join('');
  xml = xml.replace(/<\/manifest>\s*$/, tags + '</manifest>\n');
  fs.writeFileSync(file, xml, 'utf8');
  console.log('[android-optional-features] GPS, localização e retrato marcados como opcionais no AndroidManifest.xml');
};
