/*
 * visuals.js — предметные иллюстрации к заданиям: точки, сетки, доли.
 * Только безопасные DOM-узлы, без innerHTML с данными.
 */
(function (global) {
  'use strict';

  var Schet = (global.Schet = global.Schet || {});

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function counting(count, emoji) {
    var wrap = el('div', 'visual visual-count');
    var group = el('div', 'count-group');
    var total = Math.min(count, 20);
    for (var i = 0; i < total; i++) {
      var item = el('span', 'count-item', emoji || '⭐');
      item.style.animationDelay = i * 40 + 'ms';
      group.appendChild(item);
    }
    wrap.appendChild(group);
    if (count > 20) wrap.appendChild(el('span', 'count-more', '+' + (count - 20)));
    return wrap;
  }

  function grid(rows, cols, emoji) {
    var wrap = el('div', 'visual visual-grid');
    for (var r = 0; r < rows; r++) {
      var row = el('div', 'grid-row');
      for (var c = 0; c < cols; c++) {
        row.appendChild(el('span', 'grid-item', emoji || '●'));
      }
      wrap.appendChild(row);
    }
    return wrap;
  }

  function emojiGroups(items) {
    var wrap = el('div', 'visual visual-groups');
    (items || []).forEach(function (group) {
      var box = el('div', 'group-box');
      var count = Math.min(group.count || 0, 12);
      for (var i = 0; i < count; i++) box.appendChild(el('span', 'group-item', group.emoji || '⭐'));
      if ((group.count || 0) > 12) box.appendChild(el('span', 'count-more', '+' + (group.count - 12)));
      wrap.appendChild(box);
    });
    return wrap;
  }

  function polar(cx, cy, r, angleDeg) {
    var a = (angleDeg - 90) * Math.PI / 180;
    return (cx + r * Math.cos(a)).toFixed(2) + ',' + (cy + r * Math.sin(a)).toFixed(2);
  }

  function fraction(parts, filled) {
    var wrap = el('div', 'visual visual-fraction');
    var NS = 'http://www.w3.org/2000/svg';
    var size = 140;
    var c = size / 2;
    var r = c - 3;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
    svg.setAttribute('class', 'pie-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Закрашено ' + filled + ' из ' + parts + ' частей');
    for (var i = 0; i < parts; i++) {
      var a0 = (i * 360) / parts;
      var a1 = ((i + 1) * 360) / parts;
      var large = a1 - a0 > 180 ? 1 : 0;
      var d = parts === 1
        ? 'M ' + c + ' ' + (c - r) + ' A ' + r + ' ' + r + ' 0 1 1 ' + (c - 0.01) + ' ' + (c - r) + ' Z'
        : 'M ' + c + ',' + c + ' L ' + polar(c, c, r, a0) + ' A ' + r + ' ' + r + ' 0 ' + large + ' 1 ' + polar(c, c, r, a1) + ' Z';
      var path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', 'pie-part' + (i < filled ? ' on' : ''));
      svg.appendChild(path);
    }
    wrap.appendChild(svg);
    wrap.appendChild(el('div', 'fraction-label', filled + ' / ' + parts));
    return wrap;
  }

  function render(visual) {
    if (!visual) return null;
    if (visual.type === 'count') return counting(visual.count, visual.emoji);
    if (visual.type === 'grid') return grid(visual.rows, visual.cols, visual.emoji);
    if (visual.type === 'emoji') return emojiGroups(visual.items);
    if (visual.type === 'fraction') return fraction(visual.parts, visual.filled);
    return null;
  }

  Schet.visuals = { el: el, render: render };
})(typeof window !== 'undefined' ? window : globalThis);
