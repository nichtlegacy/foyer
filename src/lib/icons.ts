import {
  Activity, AudioLines, Bluetooth, Captions, CircleAlert, CircleHelp, CirclePlay, Clapperboard, Clock, CloudOff, Cpu, EyeOff, Film, Gauge, HandHeart,
  Headphones, Image, KeyRound, Languages, Loader, MailOpen, Monitor, MonitorSmartphone, Pause, ServerOff, SlidersHorizontal, Speaker, Tv, UserRound, Volume2, VolumeX, Wifi, WifiOff,
} from "lucide-react";

/**
 * Erlaubte Icon-Namen für Inhalte (Hilfe-Bereiche, Symptome). Fester Satz statt `import *`, damit nicht alle
 * Lucide-Icons im Client landen. Unbekannte Namen zeigen ein Fragezeichen; neue Namen hier ergänzen.
 */
export const ICONS = {
  activity: Activity, "audio-lines": AudioLines, bluetooth: Bluetooth, captions: Captions, "circle-alert": CircleAlert, "circle-help": CircleHelp, "circle-play": CirclePlay,
  clapperboard: Clapperboard, clock: Clock, "cloud-off": CloudOff, cpu: Cpu, "eye-off": EyeOff, film: Film, gauge: Gauge, "hand-heart": HandHeart,
  headphones: Headphones, image: Image, "key-round": KeyRound, languages: Languages, loader: Loader, "mail-open": MailOpen, monitor: Monitor,
  "monitor-smartphone": MonitorSmartphone, pause: Pause, "server-off": ServerOff, "sliders-horizontal": SlidersHorizontal, speaker: Speaker, tv: Tv, "user-round": UserRound,
  "volume-2": Volume2, "volume-x": VolumeX, wifi: Wifi, "wifi-off": WifiOff,
} as const;

export const icon = (name: string) => ICONS[name as keyof typeof ICONS] ?? CircleHelp;
