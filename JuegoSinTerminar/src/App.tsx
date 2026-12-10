import { useState } from "react";
import Lobby, { loadSettings } from "./ui/Lobby";
import GameView from "./ui/GameView";
import type { GameOpts } from "./game/game";

export default function App() {
  const [opts, setOpts] = useState<GameOpts | null>(null);
  const [settings] = useState(loadSettings);
  const [key, setKey] = useState(0);

  if (opts)
    return (
      <GameView
        key={key}
        opts={opts}
        settings={loadSettings()}
        onExit={() => {
          setOpts(null);
          setKey((k) => k + 1);
        }}
      />
    );
  return <Lobby initial={settings} onPlay={setOpts} />;
}
