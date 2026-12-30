import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useUI, type Layer } from '../store/ui';
import MusicFinder from '../pages/MusicFinder';
import { NowPlaying } from './Player';
import { AddToPlaylist, ConfirmDelete, OutputSheet, QueueSheet, SleepSheet, SpeedSheet, TrackInfo, TrackMenu } from './Sheets';
import { CoverEditor, TrackEdit } from './TrackEdit';
import { AutoPlaylist, Detail, NewPlaylist, PlaylistMenu, SmartEditor } from '../pages/Detail';
import { DoctorCat } from '../pages/Doctor';
import { FoldersSheet } from '../pages/Settings';
import { LayerMotion } from './LayerMotion';

function One({ l }: { l: Layer }) {
  const p = l.props || {};
  switch (l.kind) {
    case 'finder': return <MusicFinder />;
    case 'nowPlaying': return <NowPlaying />;
    case 'trackMenu': return <TrackMenu id={p.id} />;
    case 'trackInfo': return <TrackInfo id={p.id} />;
    case 'trackEdit': return <TrackEdit id={p.id} />;
    case 'coverEditor': return <CoverEditor id={p.id} />;
    case 'confirmDelete': return <ConfirmDelete ids={p.ids} />;
    case 'addToPlaylist': return <AddToPlaylist ids={p.ids} />;
    case 'speed': return <SpeedSheet />;
    case 'sleep': return <SleepSheet />;
    case 'output': return <OutputSheet />;
    case 'queue': return <QueueSheet />;
    case 'detail': return <Detail {...p} />;
    case 'playlistMenu': return <PlaylistMenu id={p.id} />;
    case 'newPlaylist': return <NewPlaylist />;
    case 'autoPlaylist': return <AutoPlaylist />;
    case 'smartEditor': return <SmartEditor id={p.id} />;
    case 'doctorCat': return <DoctorCat cat={p.cat} />;
    case 'folders': return <FoldersSheet />;
    case 'artist': return <Detail type="artist" name={p.name} />;
    default: return null;
  }
}

type Entry = { layer: Layer; exiting: boolean };
const EXIT_MS = 240;

export function LayerHost() {
  const layers = useUI(s => s.layers);
  const [entries, setEntries] = useState<Entry[]>(() => layers.map(layer => ({ layer, exiting: false })));
  const timers = useRef(new Map<number, number>());

  // Keep removed layers mounted until their exit motion has finished.
  useLayoutEffect(() => {
    setEntries(previous => {
      const active = new Map(layers.map(l => [l.id, l]));
      const next = previous.map(entry => {
        const layer = active.get(entry.layer.id);
        if (!layer) return { ...entry, exiting: true };
        active.delete(layer.id);
        return { layer, exiting: false };
      });
      for (const layer of active.values()) next.push({ layer, exiting: false });
      return next;
    });
  }, [layers]);

  useEffect(() => {
    const pending = timers.current;
    for (const [id, timer] of pending) {
      if (!entries.some(e => e.layer.id === id && e.exiting)) {
        window.clearTimeout(timer); pending.delete(id);
      }
    }
    for (const e of entries) {
      if (!e.exiting || pending.has(e.layer.id)) continue;
      const id = e.layer.id;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      pending.set(id, window.setTimeout(() => {
        pending.delete(id);
        setEntries(old => old.filter(x => x.layer.id !== id || !x.exiting));
      }, reduced ? 20 : EXIT_MS));
    }
  }, [entries]);
  useEffect(() => {
    const pending = timers.current;
    return () => { for (const timer of pending.values()) window.clearTimeout(timer); pending.clear(); };
  }, []);

  return <>{entries.map(({ layer, exiting }, index) => (
    <LayerMotion.Provider key={layer.id} value={{ index, exiting, replacing: !!layer.replacing, covered: index < entries.length - 1 }}>
      <One key={layer.kind} l={layer} />
    </LayerMotion.Provider>
  ))}</>;
}
