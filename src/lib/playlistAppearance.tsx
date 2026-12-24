import { Disc3, Flame, Headphones, Heart, ListMusic, Moon, Music2, Radio, Sparkles, Star, Zap } from 'lucide-react';

export const playlistColors = ['#9277ff', '#ed659c', '#ef7357', '#e7aa42', '#46b99a', '#42a9d8', '#6588ed', '#a16bc6'];
export const playlistIcons = { music: Music2, list: ListMusic, heart: Heart, star: Star, headphones: Headphones, zap: Zap, flame: Flame, disc: Disc3, radio: Radio, moon: Moon, sparkle: Sparkles };
export type PlaylistAppearance = { color?: string; icon?: string };

export function PlaylistBadge({ color, icon, size = 20 }: PlaylistAppearance & { size?: number }) {
  const validColor = color && /^#[0-9a-f]{6}$/i.test(color) ? color : playlistColors[0];
  const Icon = playlistIcons[icon as keyof typeof playlistIcons] || ListMusic;
  return <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl" style={{ color: validColor, backgroundColor: validColor + '26' }}><Icon size={size} /></span>;
}

export function PlaylistAppearancePicker({ value, onChange }: { value: PlaylistAppearance; onChange: (value: PlaylistAppearance) => void }) {
  return <div className="mb-4 space-y-3">
    <div><p className="mb-2 text-xs text-white/60">رنگ پلی‌لیست</p><div className="flex flex-wrap gap-2">
      {playlistColors.map(c => <button key={c} type="button" aria-label={'رنگ ' + c} aria-pressed={(value.color || playlistColors[0]) === c} onClick={() => onChange({ ...value, color: c })} className="h-8 w-8 rounded-full border-2" style={{ backgroundColor: c, borderColor: (value.color || playlistColors[0]) === c ? 'white' : 'transparent' }} />)}
    </div></div>
    <div><p className="mb-2 text-xs text-white/60">آیکون پلی‌لیست</p><div className="flex flex-wrap gap-2">
      {Object.entries(playlistIcons).map(([key, Icon]) => <button key={key} type="button" aria-label={key} aria-pressed={(value.icon || 'list') === key} onClick={() => onChange({ ...value, icon: key })} className={'grid h-9 w-9 place-items-center rounded-xl ' + ((value.icon || 'list') === key ? 'bg-accent text-white' : 'bg-white/8 text-white/70')}><Icon size={19} /></button>)}
    </div></div>
  </div>;
}
