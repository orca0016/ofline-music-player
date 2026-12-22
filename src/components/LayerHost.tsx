import { useUI, type Layer } from '../store/ui';
import MusicFinder from '../pages/MusicFinder';
import { NowPlaying } from './Player';
import { AddToPlaylist, ConfirmDelete, OutputSheet, QueueSheet, SleepSheet, SpeedSheet, TrackInfo, TrackMenu } from './Sheets';
import { CoverEditor, TrackEdit } from './TrackEdit';
import { AutoPlaylist, Detail, NewPlaylist, PlaylistMenu, SmartEditor } from '../pages/Detail';
import { DoctorCat } from '../pages/Doctor';
import { FoldersSheet } from '../pages/Settings';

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

export function LayerHost() {
  const layers = useUI((s) => s.layers);
  return (
    <>
      {layers.map((l, i) => (
        <One key={i + l.kind} l={l} />
      ))}
    </>
  );
}
