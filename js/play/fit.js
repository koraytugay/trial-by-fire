// Play page: the maths of fitting the sheet to the window and zooming it (no page access, so tests can run it).
'use strict';
const MapFit = (() => {
    const RAIL_W = 320;       // width of each side rail (as in css/app.css)
    const SLOT_RATIO = 0.707; // width / height of the widest sheet (102, 103, …)
    const MAP_SIZE = 0.99;    // share of the height the sheet may use
    const ZOOM_MIN = 1;       // 1 = Fit: the whole sheet is in view
    const ZOOM_MAX = 3;
    const ZOOM_STEP = 1.25;   // one press of + or −

    const clampZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
    const stepZoom = (z, dir) => clampZoom(Math.round(z * Math.pow(ZOOM_STEP, dir) * 1000) / 1000);

    // The sheet at Fit. in: window width, the height the board has (availH), the sheet's size (W x H),
    // how many rails show (2, or 1 with the left rail hidden), the grid's gap and its side padding.
    // out: fullW, the width left for the sheet beside the rails; slot, the middle column (the same on
    // every quest; with the left rail hidden it takes all of fullW); fitW and fitH, the sheet at Fit.
    function layout({ winW, availH, W, H, rails, railW = RAIL_W, gap, padX }) {
        const fullW = Math.max(0, Math.floor(winW - rails * railW - rails * gap - padX));
        const box = Math.floor(Math.min(fullW, availH * MAP_SIZE * SLOT_RATIO));
        const scale = Math.min(availH * MAP_SIZE / H, box / W);
        return { fullW, slot: rails === 1 ? fullW : box, fitW: Math.floor(W * scale), fitH: Math.floor(H * scale) };
    }
    // The frame the sheet scrolls in at a zoom: as tall as at Fit, as wide as the sheet allows. Zoomed in,
    // the middle column takes all the width left beside the rails (they move apart); at Fit it is the slot.
    function view(l, zoom) {
        const mapW = Math.floor(l.fitW * zoom);
        return { w: Math.min(zoom > 1 ? l.fullW : l.slot, mapW), h: l.fitH, mapW, slot: zoom > 1 ? l.fullW : l.slot };
    }
    return { RAIL_W, ZOOM_MIN, ZOOM_MAX, clampZoom, stepZoom, layout, view };
})();
if (typeof module !== 'undefined') module.exports = MapFit;
