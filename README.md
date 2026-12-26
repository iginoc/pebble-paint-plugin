# PEBBLE PAINT PLUGIN

Plugin Pebble derivato dall'app [Pebble Paint](https://github.com/iginoc/pebble-paint),
strutturato come il plugin demo [Image](https://github.com/coredevices/pebble-apps/tree/main/image)
di Core Devices: niente codice sul watch, solo JavaScript sul telefono e una
pagina impostazioni.

Disegni dal telefono nella pagina **Impostazioni** del plugin (pennelli a
sinistra, colori a destra, tavolozza per il colore personalizzato, **Pulisci**
azzera e imposta lo sfondo). Con **Salva disegno** il disegno viene pubblicato
come sorgente immagine: le app e le watchface compatibili possono leggerlo e
mostrarlo, per esempio come sfondo. **Rimuovi disegno salvato** interrompe le
nuove letture e aggiorna gli iscritti.

## Per gli sviluppatori

Leggi la singola istanza di `image/drawing` con `properties: ['picture']` e
`iconPixelSize: { w: 200, h: 228 }`, sostituendo le dimensioni del tuo layer.
La bitmap è in `properties.picture.image` (4 bpp, palette fino a 16 colori
Pebble). Nessun disegno salvato significa nessuna istanza. Salvare un nuovo
disegno mantiene lo stesso instance ID (`drawing`) e aggiorna gli iscritti.
Il disegno è conservato come lista di tratti vettoriali, quindi la bitmap
viene rasterizzata alla dimensione esatta richiesta, inclusi schermi interi
200 × 228 e 260 × 260.

## Build e test

```sh
npm test
pebble build
```

I plugin sono disattivati di default: attivarli nell'app Pebble in
Impostazioni → Plugin, poi Apps → Plugins → My Plugins → PEBBLE PAINT PLUGIN
→ Settings.

## Struttura

```
src/plugin/index.js   Script del plugin: sorgente image/drawing e handler config
src/config.html       Editor di disegno (pagina impostazioni)
src/icon.svg          Icona del plugin
package.json          Manifest: projectType plugin, UUID, sorgenti dichiarate
wscript               Build plugin: PBW con solo script e config page
test/plugin.test.cjs  Test dello script del plugin
```
