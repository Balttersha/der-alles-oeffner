// PDF-Koordinaten-Mathematik (Canvas <-> PDF). UMD: Renderer (window.AOPdf) + Node-Tests.
// PDF-Ursprung ist unten-links, Canvas oben-links -> Y wird gespiegelt.
(function (root, factory) {
  const lib = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  if (root) root.AOPdf = lib;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function canvasToPdf(x, y, scale, pageHeight) {
    return { x: x / scale, y: pageHeight - y / scale };
  }

  function rectToPdf(rc, scale, pageHeight) {
    const minX = Math.min(rc.x0, rc.x1), maxX = Math.max(rc.x0, rc.x1);
    const minY = Math.min(rc.y0, rc.y1), maxY = Math.max(rc.y0, rc.y1);
    return {
      x: minX / scale,
      y: pageHeight - maxY / scale,
      width: (maxX - minX) / scale,
      height: (maxY - minY) / scale
    };
  }

  function pathToPdf(points, scale, pageHeight) {
    return points.map((p) => canvasToPdf(p.x, p.y, scale, pageHeight));
  }

  return { canvasToPdf, rectToPdf, pathToPdf };
});
