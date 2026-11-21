import React, { useEffect, useRef, useState } from 'react';
import GraphCanvas from '../animation/GraphCanvas.jsx';
import data from '../../data/graphs/SuffixTree-Cases.json';

const empty = { nodes: [], edges: [], nodesStyle: data.nodesStyle, edgesStyle: data.edgesStyle };
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const blend = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');

// Retain a live GraphCanvas scene. Only changed topology is added/removed;
// incarnation IDs isolate its asynchronous exit animations from rapid undo/redo.
export default function SuffixTreeCanvas({ tree, layout, frame }) {
  const [controller, setController] = useState(null);
  const scene = useRef({ nodes: new Map(), edges: new Map(), serial: 0 });
  useEffect(() => {
    if (!controller) return;
    const state = scene.current, desiredNodes = new Set(tree.nodes.map(n => n.id));
    const desiredEdges = new Map(tree.edges.map(e => [e.id, e]));
    for (const [id, e] of state.edges) {
      const next = desiredEdges.get(id);
      if (!next || next.source !== e.source || next.target !== e.target) {
        controller.deleteEdge(e.renderId); state.edges.delete(id);
      }
    }
    for (const [id, n] of state.nodes) if (!desiredNodes.has(id)) {
      controller.deleteNode(n.renderId); state.nodes.delete(id);
    }
    const matches = new Set(frame.occurrences ?? []), colors = [];
    for (const n of tree.nodes) {
      const leaf = n.suffix !== undefined;
      const fill = matches.has(n.suffix) ? '#a7f3d0' : frame.focus === n.id ? data.colors.activeNode : leaf ? data.colors.leaf : data.nodesStyle.fill;
      let entry = state.nodes.get(n.id);
      if (!entry) {
        entry = { renderId: `st-n-${++state.serial}`, fill };
        state.nodes.set(n.id, entry);
        controller.addNode({ id: entry.renderId, ...layout.positions[n.id], label: '', style: { ...data.nodesStyle, type: leaf ? 'square' : 'circle', fill } });
      } else if (entry.fill !== fill) colors.push({ entry, from: entry.fill, to: fill });
    }
    for (const e of tree.edges) if (!state.edges.has(e.id)) {
      const entry = { ...e, renderId: `st-e-${++state.serial}` };
      state.edges.set(e.id, entry);
      controller.addEdge({ id: entry.renderId, source: state.nodes.get(e.source).renderId, target: state.nodes.get(e.target).renderId, style: { ...data.edgesStyle, ...e.style } });
    }
    let raf, start;
    const tick = now => {
      start ??= now;
      const t = Math.min(1, (now - start) / 550);
      for (const { entry, from, to } of colors) {
        entry.fill = blend(from, to, t);
        controller.updateNode({ id: entry.renderId, style: { fill: entry.fill } });
      }
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    if (colors.length) raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [controller, tree, layout, frame]);
  return <GraphCanvas width={layout.width} height={layout.height} graphData={empty} onInit={setController} enableDrawing={false} backgroundColor={0xffffff} />;
}
